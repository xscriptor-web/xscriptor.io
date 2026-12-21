---
title: "Filesystem e VFS — La frontiera del nucleo — VI"
description: "Studio del VFS, della risoluzione dei percorsi, dei mount classici e moderni, di ext4, tmpfs, overlay, page cache, permessi, consistenza davanti a interruzioni e notifiche, con confronto tra kernel e il caso Kavrion."
keywords: ["VFS", "risoluzione dei percorsi", "mount", "openat2", "ext4", "journaling", "tmpfs", "overlayfs", "page cache", "xattr", "inotify", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 6
categories: ["Tecnologia", "Ricerca", "Sistemi operativi", "Filesystem"]
image: "/images/blog/nucleo-frontera-6.webp"
---

# Filesystem e VFS — La frontiera del nucleo — VI

## Riassunto

Questa parte studia il VFS e i suoi oggetti, la risoluzione dei percorsi e i suoi controlli contro le fughe, l'API di mount classica e la nuova API per descrittori, i namespace di mount e la propagazione. Esamina le famiglie di filesystem (ext4, tmpfs, devfs/devpts, procfs, sysfs, cgroup2, overlay, 9p, vfat), la consistenza e il journaling davanti a interruzioni, la page cache e il writeback, permessi, xattr, notifiche e osservabilità. Si confrontano Ferrix, Ferrite, Rux, Zinnia, Asterinas e altri kernel (istantanea 2026-12-18), con un caso di studio circoscritto su Kavrion (taglio 2026-12-20).

## 1. Oggetti del VFS e contratto delle operazioni

Il VFS separa nomi dall'archiviazione e coordina risoluzione dei percorsi, permessi, mount impilati e `bind`, page cache, `mmap`, lock (`flock`, POSIX/OFD), `fsync`/`sync`, `statfs` e notifiche. Concentra dettagli di ABI (`statx`, flag `O_*`, `errno`, tipi di dentry, `renameat2`, xattr), così un guasto del VFS si osserva come incompatibilità di userspace.

| Oggetto | Responsabilità |
|---|---|
| Superblocco / mount | filesystem montato, opzioni, identità e ciclo di vita |
| Inode | metadati, tipo, permessi, dimensione e operazioni |
| Dentry | voce di directory e cache di risoluzione dei nomi |
| File | istanza aperta: inode, offset, flag e modalità di accesso |
| Mount | relazione tra punto di mount, radice del FS e tabella dei mount |
| Path | risultato della risoluzione con protezione contro le fughe |

Linux e i kernel POSIX usano inode, dentry, file e superblocco con tabelle di descrittori; i modelli di handle con diritti (Ferrix con nove oggetti, Scarlet) riutilizzano oggetti comuni tra ABI. Ferrix e vibeOS unificano memoria anonima, page cache, shm e DMA in un `Vmo`; Rux usa un path walk quasi senza lock e dentry negative; Zinnia organizza il VFS in modo modulare.

## 2. Risoluzione dei percorsi e sicurezza del path walk

La risoluzione percorre il path componente per componente, applica `.` e `..`, espande i symlink con un contatore di salti e attraversa i punti di mount. I limiti di lunghezza (4 KiB nella configurazione attuale di Kavrion, come `PATH_MAX` in Linux) e di profondità circoscrivono costo e ricorsione. `O_NOFOLLOW` rifiuta un symlink finale, `O_PATH` ottiene un descrittore per operazioni di percorso senza aprire il file e `openat2` ammette `RESOLVE_*` (`BENEATH`, `IN_ROOT`, `NO_SYMLINKS`, `NO_MAGICLINKS`, `NO_XDEV`, `CACHED` in Linux) per confinare la risoluzione o proibire i salti. Si verificano fughe da `chroot` o namespace, e i symlink magici (`/proc/<pid>/ns/*`, `/proc/self/fd/*`) esigono cautela con `O_NOFOLLOW` e `readlink`.

La cache dei nomi combina prestazioni e correttezza. Rux usa un path walk quasi senza lock con rivendicazioni tipizzate (`WalkClaim`) in banchi di lettori per CPU, pubblicazione di un altro banco da parte degli scrittori e rilascio differito; le dentry negative vengono memorizzate contro la generazione del genitore. Kavrion mantiene un `dir_cache` per mount (LRU di 16.384 voci, `Hit`/`Absent`) invalidato in `create`, `mkdir`, `unlink`, `rmdir`, `symlink`, `hard_link` e `rename`, e un `inode_cache` con `Weak<InodeSlot>`. Ogni mutazione deve invalidare le voci interessate; un guasto produce errori intermittenti. Ferrite usa dcache e callback di `epoll`; Zinnia ha trovato attriti con `dyn Trait`/vtable e mutabilità interna.

## 3. Mount, nuova API e namespace

L'API classica si basa su `mount(2)` e `umount2`: `bind` e `bind` ricorsivo, `remount`, `move`, *overmount* e *detach* con `MNT_DETACH`; `pivot_root` e `chroot` cambiano la radice. La nuova API sostituisce i nomi con i descrittori: `fsopen` apre il contesto del filesystem, `fsconfig` fissa le opzioni, `fsmount` crea un mount scollegato, `move_mount` lo unisce all'albero, e `open_tree`, `fspick` e `mount_setattr` clonano, selezionano e cambiano attributi senza corse con il nome. systemd e i container esigono almeno `tmpfs`, `sysfs`, `proc`, `ext4`, `overlay` e `cgroup2`, e `/proc/self/mountinfo` con ID coerenti con `statx`, opzioni e propagazione. I pseudo-filesystem non devono essere forzati in sola lettura se systemd ha bisogno di scrivere; `statx` deve riportare `STATX_ATTR_MOUNT_ROOT` e `st_dev`/`st_rdev` coerenti.

I namespace di mount (`unshare(CLONE_NEWNS)`, `setns`) isolano l'albero per processo e sono visibili in `/proc/<pid>/ns/mnt`; la propagazione `shared`, `slave`, `private` e `unbindable` è maturità avanzata e, se manca, si restituisce un errore onesto. Ferrix ha progettato i namespace fin dall'inizio; Asterinas implementa propagazione, nuova API, overlayfs e virtio-fs con xfstests. Kavrion copre mount classico e `fsopen`/`fsconfig`/`fsmount`/`move_mount`, con `open_tree`/`fspick`/`mount_setattr` secondo il codice, namespace mnt/UTS reali e il resto con `EINVAL`/`ENOSYS`; `open_tree_attr` (467) è benigno non implementato e la propagazione resta in sospeso.

## 4. Famiglie di filesystem

| FS | Funzione | Note e confronto |
|---|---|---|
| ext4 | disco, journal opzionale | extent tree, xattr/ACL, `fsync`; Ferrite e Rux con JBD2; Rux con htree e checksum |
| tmpfs | file in memoria | shm, `/tmp`, `/run`; coerente con `mmap` e writeback |
| devfs / devpts | nodi e PTY | `/dev` e PTY UNIX98; udev dipende da sysfs e `uevent` |
| procfs / sysfs | interfaccia kernel-userspace | `/proc/<pid>`, `mountinfo`, `ns`; bus, classi e `uevent` |
| cgroup2 | controllo e contabilità | file di controllo, eventi, contabilità CPU |
| overlay | RO + strato superiore RW | `copy-up`, whiteout, xattr, coerenza di page cache |
| 9p | condivisione via virtio | laboratorio e host, RO/RW |
| vfat | FAT32 per la ESP | aggiornamenti di avvio |
| btrfs / LUKS | COW e cifratura | Ferrix btrfs RW in ring 3; LUKS fuori dal MVP |

I pseudo-filesystem sono superficie di ABI: udev, logind, NetworkManager e systemd leggono e scrivono sysfs, procfs e cgroup2, e i loro attributi e permessi contano come quelli di un FS su disco. Overlay avvia un live senza modificare il mezzo (base RO su tmpfs/erofs/squashfs e strato superiore scrivibile), ma la persistenza reale esige un dispositivo scrivibile e un recupero provato; i suoi test sono creazione, modifica e cancellazione nello strato superiore, rename tra strati, hardlink, permessi, xattr, mount annidati e xfstests. vfat copre la ESP e gli aggiornamenti di KBI.

Ferrix dimostra btrfs RW da un driver di disco in ring 3 con replay del log tree e `btrfs check` dopo centinaia di interruzioni di QEMU; Ferrite copre ext4 con JBD2, FAT32 e tmpfs/procfs/sysfs; Rux, ext4 con htree, checksum e jbd2; Asterinas, overlayfs e virtio-fs con xfstests; DragonOS include FUSE.

## 5. Consistenza, journaling e ext4-ro

Il journaling registra le transazioni di metadati in un log prima di applicarle, così dopo un'interruzione il replay recupera quelle confermate e scarta quelle incomplete; JBD2 è il meccanismo di ext4. Senza journal, le scritture di metadati non sono atomiche e un power-cut può lasciare il FS inconsistente: è una decisione di portata, non una proprietà di produzione. La durabilità si dimostra sperimentalmente: uccidere QEMU in momenti casuali durante le scritture e verificare `e2fsck` e il mount, verificare `fsync` di file e directory, verificare atomicità e visibilità di `rename` dopo l'interruzione e, se c'è journal, provare il replay. Strumenti esterni (`e2fsck`, `btrfs check`, `xfs_io`) servono da oracolo indipendente.

Ferrite implementa ext4 con replay JBD2; Rux usa ext4 con extent tree, htree, checksum e jbd2 e lo sottopone a xfstests; Ferrix usa btrfs con replay del log tree e verifica con `btrfs check` dopo centinaia di interruzioni di QEMU; Asterinas impiega xfstests per overlayfs e virtio-fs. Kavrion separa `libs/ext4-ro`, un parser puro testabile su host (`readdir_inode(ino)`, lettura/scrittura circoscritta, senza dipendenze dal kernel), che non sostituisce i test dell'ext4 RW; il suo ext4 senza journal è dettagliato nel caso di studio.

## 6. Page cache, mmap e writeback

La page cache indicizza pagine da 4 KiB per `(inodo, offset)` e serve `read`, `write`, `mmap`, `tmpfs` e memoria condivisa. Una scrittura in `tmpfs` o in un file mappato deve essere visibile a `read` e ad altri mapping, e `msync`/`munmap` devono rispettare il contratto. I buffer DMA o i mapping di dispositivo fissano pagine non reclamabili; sotto pressione, quelle pulite vengono scartate e quelle sporche scritte o trattenute. I watermark di scrittura sporca e il writeback evitano di esaurire la memoria, e le cache di metadati (dentry e inode) dominano l'avvio in sistemi con migliaia di file: la loro invalidazione conta quanto il loro tasso di successo.

Ferrix e vibeOS unificano memoria anonima, page cache, shm e DMA in un `Vmo`: un driver di blocco riempie lo stesso oggetto che serve la page cache, senza copie. Rux mantiene una page cache globale con LRU, reverse mapping, `kswapd`, swap nei PTE, huge page, OOM e memory cgroup. In Kavrion la page cache globale usa una LRU `BTreeSet<(last_used, Key)>` (`O(log n)`), 4096 pagine (16 MiB) e bypass delle letture ≥128 KiB; `tmpfs` supporta `MAP_SHARED|PROT_WRITE` con pin, PTE condivise e writeback su `munmap`, uscita o `msync`.

## 7. Permessi, xattr, lock e notifiche

I permessi si verificano nel punto d'uso e non solo all'apertura: lettura, scrittura ed esecuzione, proprietario/gruppo/altri, capacità, `setuid`/`setgid`, *sticky bit* e flag di mount (`ro`, `nosuid`, `nodev`, `noexec`, `nosymfollow`). Gli xattr (`getxattr`/`setxattr`/`listxattr`/`removexattr`) trasportano `security.capability` per le file capabilities e le ACL POSIX; udev e logind dipendono dal fatto che ACL e xattr siano completi nei punti che usano. I lock (`flock`, POSIX/OFD) necessitano di una chiave stabile di inode per file non regolari (`/dev/console`, FIFO, chardev), e un FIFO aperto `O_RDWR` (`PipeDual`) è necessario per `dm-event`.

Le notifiche si appoggiano su `inotify` reale, con chiave `(fs_id, ino)` e semantica di `CLOSE_WRITE`, `MOVED_FROM`/`MOVED_TO`, `DELETE_SELF` e `IGNORED`, usata da editor, file manager e alternative a udev. `cgroup2` sintetizza `IN_MODIFY` sui cambi di `procs`, `threads` e `freeze`, e `DELETE_SELF`/`IGNORED` su `rmdir`; `fanotify` resta fuori dal MVP. L'integrazione con `poll`/`epoll` deve risvegliarsi quando arriva un evento, si chiude l'estremo o cambia la risorsa.

## 8. Osservabilità, test e lacune

L'osservabilità inizia nei log del kernel su seriale (`kernel: enosys`, `panic`, `oops`, `I/O error`, `corrupt`, `failed`) e prosegue nel guest con `mount`, `findmnt`, `df`, `stat`, `lsattr`, `getfattr`, `fsck.ext4` (solo offline), `dmesg` e `journalctl -k`. I test di host coprono parser, extent, checksum e strutture on-disk (`cargo test -p kernel-fs --offline`, `cargo test -p ext4-ro --offline`); gli smoke coprono `fsmeta`, `9p`, `nvme`, `virtio`, partizioni, persistenza, overlay, `filemap` e PTY. Il livello successivo è la tracciabilità (tracefs, kallsyms, kprobe, sysrq, wchan, rilevatori di lockup) e il fuzzing on-disk.

Le lacune tipiche sono suite differenziali (`xfstests`, LTP di FS), test di power-cut e corruzione controllata, propagazione e nuova API complete, ACL/xattr completi, vfat a runtime e politiche fini di reclaim, swap e contabilità.

## 9. Caso di studio: Kavrion e X

| FS | Stato | Note |
|---|---|---|
| ext4 | RW, senza journal | extent tree, symlink, xattr/ACL/`security.capability`, `fsync`/`statfs`, `mknod`; persistenza verificata in QEMU |
| tmpfs | RW | `MAP_SHARED` scrivibile con pin e PTE condivise, writeback su `munmap`/uscita/`msync`, senza tetto fisso di 64 MiB |
| devfs / devpts | RW | nodi block/char, symlink, `/dev/tty0`, `/dev/null`, `/dev/zero`, `/dev/random`; PTY UNIX98 |
| procfs / sysfs | dinamici | `/proc/<pid>`, `self`, `fdinfo`, `maps`, `mountinfo`, `ns`, `sys/kernel`; bus/classi, `uevent` e hook cgroup2 |
| cgroup2 | parziale/maturo | file di controllo, `cgroup.events` sintetico, contabilità CPU; stats e controller in evoluzione |
| overlay | disponibile | persistenza e live; mancano test di copy-up, whiteout e xattr |
| 9p (virtio) | RO/RW | client su virtio; laboratorio e host |
| vfat | driver per ESP | senza mount a runtime nel kernel storico |
| btrfs / LUKS | fuori dal MVP | non prometterli senza design e test di crash |

L'ext4 di Kavrion è la radice del MVP e funziona senza journal; conserva uid/gid/mode/times/nlink, xattr/ACL/`security.capability`, `mknod`, `fsync`/`sync` e `statfs`, con persistenza verificata in QEMU. Usa `dir_cache` LRU di 16.384 voci (`Hit`/`Absent`) invalidato in `create`, `mkdir`, `unlink`, `rmdir`, `symlink`, `hard_link` e `rename`, `inode_cache` con `Weak<InodeSlot>`, `MountContext` in `inode.rs`, read-ahead di 8 blocchi (32 KiB) e block cache di 2 MiB. Le sue misurazioni locali hanno ridotto `stat /usr/bin/ls` da 1,004 a 0,068 ms e `scandir+stat /usr/bin` da 1.365,6 a 186,7 ms. L'overlay si usa per persistenza e live (base in sola lettura e superiore scrivibile), con copy-up, whiteout, xattr e coerenza di page cache come aree da testare; su tmpfs/erofs/squashfs avvia senza modificare il mezzo, ma la persistenza reale necessita di un dispositivo scrivibile e di un recupero provato.

Lacune dichiarate: (1) ext4 con journal JBD2 o politica di recupero; (2) xfstests/LTP di FS locali per VFS, ext4, overlay, tmpfs e xattr; (3) test di power-cut e corruzione controllata; (4) propagazione dei mount e nuova API completa (`open_tree`, `move_mount`, `mount_setattr`); (5) ACL/xattr completi per udev/logind/journald; (6) FAT32/vfat a runtime per `x kernel list` e aggiornamenti di KBI; (7) reclaim fine, swap e contabilità di memoria.

## Conclusioni

Il VFS e i filesystem concentrano buona parte della compatibilità osservabile: percorsi senza fughe, mount con semantica precisa, coerenza tra page cache, `mmap` e writeback, permessi nel punto d'uso e notifiche reali. La durabilità si dimostra con journaling e test di power-cut, non con la presenza di un filesystem nella tabella dei supporti; Ferrix, Ferrite, Rux e Asterinas illustrano livelli diversi di questa evidenza. In Kavrion, ext4 senza journal, overlay senza test di copy-up, API di mount incompleta e lacune di xattr e reclaim delimitano un MVP funzionale che non promette ancora durabilità di produzione.

---

*Serie «La frontiera del nucleo»: [indice](../introduccion-y-metodo/) · precedente: [Sicurezza e isolamento — La frontiera del nucleo — V](../seguridad-y-aislamiento/) · successivo: [Rete, driver e hardware — La frontiera del nucleo — VII](../red-drivers-y-hardware/).*
