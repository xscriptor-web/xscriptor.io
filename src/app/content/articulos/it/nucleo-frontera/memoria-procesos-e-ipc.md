---
title: "Memoria, processi e IPC — La frontiera del nucleo — IV"
description: "Studio della memoria fisica e virtuale, page cache e writeback, processi, segnali, pianificazione, sincronizzazione, IPC e namespace nei kernel; protezioni, limiti e il caso di Kavrion."
keywords: ["gestione della memoria", "paginazione", "page cache", "processi e thread", "segnali", "pianificazione della CPU", "futex", "epoll", "AF_UNIX", "namespace", "cgroup", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 4
categories: ["Tecnologia", "Ricerca", "Sistemi operativi", "Memoria"]
image: "/images/blog/nucleo-frontera-4.webp"
---

# Memoria, processi e IPC — La frontiera del nucleo — IV

## Riassunto

Questa parte esamina i sottosistemi che sostengono l'esecuzione dei processi: allocator fisici e virtuali, tabelle delle pagine, VMA, page cache, writeback e pressione della memoria; protezioni come W^X, SMEP/SMAP/UMIP, guard page, guasti recuperabili e KASLR/ASLR; creazione di processi e thread, caricamento ELF, segnali e `siginfo`; pianificazione, sincronizzazione e IPC con le loro regole di semantica; e namespace, cgroup e sandbox. Si confrontano Ferrite, Rux, Ferrix, Zinnia, Moss e altri kernel, e si circoscrive il caso di Kavrion con i suoi limiti e valori osservati. Dati esterni: istantanea 2026-12-18; Kavrion: taglio 2026-12-20.

## 1. Memoria fisica: allocator precoce, frame e heap

L'allocator precoce riserva pagine per tabelle, stack e strutture minime con bump o liste fisiche, e viene liberato quando entra in servizio l'allocator di frame. Questo opera su pagine da 4 KiB e blocchi di ordine superiore: l'algoritmo buddy divide e fonde blocchi contigui, con liste per ordine e per zona (`DMA32` e `NORMAL` su x86_64 con memoria alta). Le pagine per CPU riducono la contesa dei lock; Rux combina buddy, `pagesets` per CPU e allocazione per zone, e Ferrite e Ferrix impiegano buddy con heap.

Sui frame si costruisce l'heap del kernel con cache di tipo slab/slub per dimensione o tipo. Le allocazioni devono essere fallibili: un guasto di memoria in un percorso del kernel propaga un errore tipizzato, non provoca panico. Rux aggiunge slab con `magazine` e documenta stack da 16 KiB con guard page; Asterinas concentra la memoria scalabile in `CortenMM`. Gli oggetti grandi necessitano di un heap controllato: gli stack di kernel di Zinnia sono arrivati a ≥28 KiB e fino a 128 KiB in debug, il che illustra il rischio di pile grandi.

## 2. Memoria virtuale: tabelle, VMA e page cache

Ogni processo possiede uno spazio di indirizzi tradotto da tabelle a quattro livelli su x86_64 (PML4, PDPT, PD e PT), con pagine grandi da 2 MiB o 1 GiB quando conviene. Il kernel condivide la propria metà alta o un direct map, e ogni mapping utente è descritto da un VMA che fissa intervallo, permessi, backing e politica di crescita. `brk`, `mmap`, `munmap`, `mprotect`, `mremap` e `madvise` modificano questo insieme; Ferrite organizza i VMA in un albero B.

La memoria viene allocata su richiesta: il primo accesso provoca un page fault che installa il frame, e la copy-on-write di `fork` condivide pagine in sola lettura finché una scrittura non le separa. Refcount e pin devono essere esatti: una pagina mappata, fissata per DMA o integrata nella page cache non può essere reclamata mentre è in uso. Ferrix e vibeOS unificano memoria anonima, page cache, memoria condivisa e buffer DMA in un oggetto `Vmo`; Rux mantiene una page cache globale con reverse mapping, `kswapd`, swap nei PTE, huge page, OOM e memory cgroup. Un pin errato corrompe silenziosamente `mmap`, page cache e DMA.

## 3. Protezioni di memoria e guasti recuperabili

La politica di base è W^X: una pagina non può essere scrivibile ed eseguibile contemporaneamente, salvo un JIT che gestisca esplicitamente il cambio di permesso in memoria anonima privata. Il direct map non è mappato eseguibile, il testo del kernel è in sola lettura ed eseguibile, e i dati sono in sola lettura o non eseguibili. SMEP, SMAP, UMIP e NX impediscono al kernel di eseguire o leggere memoria utente al di fuori delle routine di copia, che validano intervallo e overflow. Le guard page separano stack del kernel e mapping critici.

Un guasto in una copia da o verso utente deve restituire `-EFAULT` al processo e non abbattere mai il kernel; è la controparte del non fidarsi dei puntatori utente. KASLR e ASLR contano solo se sono attivi e verificati contro il codice vigente, non per documentazione vecchia. Ferrix documenta una VM *higher-half* con W^X e OchraOS fissa KASLR e W^X come obiettivi espliciti; sono controlli che si verificano.

## 4. Page cache, writeback e consistenza

La page cache indicizza pagine da 4 KiB per `(inodo, offset)` e serve letture, `mmap`, `tmpfs` e memoria condivisa. Una LRU globale con bypass delle letture grandi scarica lo streaming, e i watermark di pagine sporche attivano il writeback per non esaurire la memoria. `tmpfs` condiviso e scrivibile necessita di writeback su `munmap`, uscita del processo o `msync`; la consistenza tra `read`, `write`, `mmap` e `fsync` è contratto di userspace.

Sotto pressione, il reclaim espelle pagine pulite, scrive quelle sporche e, se esiste, ricorre allo swap; l'OOM killer agisce quando non c'è via d'uscita. Rux incorpora kswapd, swap e OOM; Ferrite e Ferrix mantengono un reclaim di base e danno priorità ai filesystem con replay. La durabilità dipende dal filesystem: Ferrite usa ext4 con replay JBD2, Ferrix btrfs con log tree e `btrfs check` dopo interruzioni, e Rux ext4 con checksum e jbd2. Un ext4 senza journal lascia metadati potenzialmente inconsistenti davanti a un power-cut; promettere durabilità esige journal o una politica di recupero provata.

## 5. Processi, thread, ELF e segnali

Un processo riunisce spazio di indirizzi, tabella dei descrittori e credenziali; i thread condividono totalmente o parzialmente queste risorse secondo `clone`. `clone`/`clone3` accettano `CLONE_VM`, `CLONE_FILES`, `CLONE_THREAD`, `CLONE_SIGHAND` e altri flag, con `pidfd`; `fork`, `vfork`, `execve`, `wait4`/`waitid` (incluso `P_PIDFD`) completano il ciclo. TLS usa la base di segmento del thread, e credenziali e priorità possono essere per processo o per thread.
`execve` sostituisce l'immagine: ELF64 statico, PIE e static-PIE (`ET_DYN` con bias), dinamico con `PT_INTERP`, `auxv` completo e stack iniziale allineato. I segnali standard e real-time usano `siginfo`, `SA_SIGINFO`, `SA_ONSTACK`, `SA_RESTART`, stack alternativo, `rt_sigreturn`, `rt_sigqueueinfo`/`rt_tgsigqueueinfo`, `alarm`, `setitimer` e `signalfd`. Le maschere e i pendenti sono per thread; `/proc/<pid>/status` deve pubblicare `SigPnd`, `ShdPnd`, `SigBlk`, `SigIgn` e `SigCgt` reali, dai quali dipendono systemd, journald, udev e NetworkManager. La consegna è autorizzata per UID e capacità, e un segnale interrompe una syscall bloccante con `EINTR` o la riavvia secondo `SA_RESTART`.

## 6. Pianificazione, tempo e sincronizzazione

Senza preemption, un ciclo in userspace blocca la macchina. Uno scheduler generale combina classi: stop, deadline (EDF/CBS) per le scadenze, tempo reale FIFO/RR, fair di tipo EEVDF o CFS e idle. Rux usa una coda globale con cinque classi senza migrazione; Ferrite usa run queue per CPU con work stealing, tickless e topologia ibrida P/E; Ferrix ripartisce domini Throughput, SoftRt e HardRt, con cambio in punto di quiescenza e stealing solo in Throughput; Moss porta EEVDF su UP e SMP con IPI.

In SMP servono run queue, bilanciamento, affinità, migrazione, IPI di reschedule e TLB shootdown; senza questi pezzi, un design etichettato SMP si comporta come UP sotto carico. La sincronizzazione distingue spinlock per sezioni brevi, mutex e semafori per percorsi bloccabili, `futex` con eredità di priorità, e RCU o seqlock per letture frequenti. Rux codifica chiavi di lock, timer tipizzati e per-CPU nei tipi; Ferrite usa lockdep in esecuzione; Moss impedisce per tipi di trattenere uno spinlock attraverso `.await`; Loom e SPIN modellano primitive.

La valutazione misura latenza di `pick`, ritenzione del lock della runqueue, cambio di contesto, latenza di risveglio e `cyclictest` p99 con 1, 4, 8 o 24 CPU. Come riferimento misurato, Rux pubblica `pick` di 89–98 ns, ritenzione del lock di 241–273 ns e cambio di contesto di 1,23 µs; le cifre altrui servono a progettare la propria misurazione. Il tempo si appoggia su TSC calibrato, HPET o LAPIC, con timer per deadline e `nanosleep` reale.

## 7. IPC e meccanismi di attesa

| Meccanismo | Semantica chiave | Errori frequenti |
|---|---|---|
| Pipes e FIFO | `pipe2`, `O_NONBLOCK`, `O_RDWR`; EOF, `EPIPE` | Non risvegliare alla chiusura dell'altro estremo; dimenticare `O_RDWR` di `dm-event` |
| `futex` | Attesa e risveglio, PI, robust list | Perdita di wakeup o spurious wake mal gestiti; base di glibc e compositor |
| `eventfd`, `timerfd`, `signalfd` | Contatore, scadenza e maschera integrati con `poll`/`epoll` | Necessari per libwayland, GLib, systemd e Qt |
| `epoll`/`poll` | Livello ed edge (`EPOLLET`, `EPOLLONESHOT`) | Risvegli di troppo per attività altrui; non risvegliare con segnale o chiusura |
| `memfd_create` | Memoria anonima condivisa con sealing | Sealing superficiale; usato da `wl_shm` e D-Bus |
| AF_UNIX | Stream, datagram, seqpacket, socket astratti | `SCM_RIGHTS` deve condividere l'oggetto reale, non duplicare il numero |
| Netlink | `ROUTE`, `GENERIC`, uevent; ACK e dump | `nlmsg_pid` e padding errati rompono iproute2 |

Le completion di operazioni bloccanti devono essere associate alla risorsa logica —il leader del gruppo di thread— e non al thread che ha chiamato; da questa invariante dipendono `poll`, `epoll` e le deadline. In AF_UNIX, `SO_PASSCRED`, `SO_PEERCRED` e `SO_PASSPIDFD` sono critici per D-Bus e systemd, e `SIOCOUTQ` non può restituire `ENOTTY`. I descrittori duplicati condividono l'oggetto sottostante; `SCM_RIGHTS` trasferisce un riferimento a quell'oggetto, così chiudere l'emittente non invalida il descrittore ricevuto.

## 8. Namespace, cgroup e sandbox

I namespace isolano viste del sistema: mount, UTS, PID, rete, IPC, utente, cgroup e tempo, visibili in `/proc/<pid>/ns/*` e manipolabili con `unshare`/`setns`. Il namespace di mount gestisce la propagazione; quello di PID converte il proprio init in reaper; quello di rete fornisce interfacce e veth; quello di utente mappa UID e GID. cgroup2 unifica la gerarchia in controller di CPU, memoria, PID e I/O, con file di controllo e delega. Una modifica in `procs`, `threads` o `freeze` emette `IN_MODIFY` sintetico, e `rmdir` produce `DELETE_SELF`/`IGNORED`.

Il sandbox combina seccomp BPF, capacità e `securebits`, file capability, permessi VFS (`noexec`, `nodev`, `nosymfollow`), `openat2` con `RESOLVE_*`, chroot e isolamento dei dispositivi tramite IOMMU. La lezione di Ferrix è progettare i namespace fin dall'inizio; aggiungere tabelle globali senza quel piano obbliga a tracciarle dopo. Rux integra il memory cgroup e DragonOS copre namespace, netns e veth, mentre Asterinas valida overlay e virtio-fs con xfstests.

## 9. Caso di studio: Kavrion, limiti e valori osservati

Kavrion documenta limiti espliciti per processo e oggetto, rivisti contro il codice vigente perché la documentazione vecchia differisce:

| Parametro | Valore attuale o documentato |
|---|---|
| Regione alta dell'utente | 1 GiB nel codice attuale (documentazione vecchia: 256 MiB) |
| `MAX_VMAS` | 1024 (documentazione vecchia: 256) |
| Processi e descrittori | 2048 processi; 4096 descrittori per processo |
| Lunghezza del percorso | 4 KiB |
| Heap UEFI | 512 MiB nell'evoluzione recente (design iniziale: arena fissa da 64 MiB) |
| Page cache globale | 4096 pagine = 16 MiB per default; bypass di letture ≥128 KiB |
| Cache ext4 | `dir_cache` LRU di 16.384 voci; read-ahead di 8 blocchi/32 KiB; block cache di 2 MiB |

La memoria fisica usa buddy con ordini 0..10 (4 KiB..4 MiB), zone `DMA32`/`NORMAL` e heap slab/slub-like con allocazioni fallibili; quella virtuale, tabelle a quattro livelli con huge page da 2 MiB/1 GiB, VMA con permessi, COW e demand paging. La page cache globale usa una LRU con `BTreeSet<(last_used, Key)>` di costo `O(log n)`; `tmpfs` sostiene `MAP_SHARED|PROT_WRITE` con pin, PTE condivise e writeback su `munmap`, uscita o `msync`. Il `brk` shrink libera pagine completamente libere, correzione necessaria dopo un caso di corruzione dell'heap in PID 1, e `mremap` copre la dipendenza di Mesa e LLVM. Protezioni: W^X, direct map non eseguibile, SMEP/SMAP/UMIP/NX, guard page e guasti recuperabili; KASLR/ASLR, da verificare contro il codice. Reclaim e OOM sono di base; swap e politiche avanzate restano fuori dal MVP.

Il focus storico dello scheduler è UP (`-smp 1`) con pianificazione fair preemptiva; la base ammette SMP e AP, ma lo scheduler multi-CPU maturo, gli IPI, il TLB shootdown e RCU restano come debito. Il TSC è calibrato contro PIT ed è leggibile con interruzioni disabilitate, con calibrazione LAPIC e timer POSIX e `nanosleep` reali. Come riferimento, `getpid` è stato misurato in ~0,66 µs su QEMU contro un obiettivo di <1 µs, e `cyclictest` p99 <1 ms su QEMU è un obiettivo di design. Le operazioni pendenti di console, `poll`/`epoll` e deadline sono indicizzate per lo slot del leader del gruppo (`resource_slot_for`): associarle al thread chiamante provocava crash di GLib e NetworkManager e falsi `POLLNVAL`. Modifiche in `process/pending/{complete,deadline}.rs` esigono test di regressione. `PipeDual` copre `O_RDWR` per `dm-event`; `signalfd`, `eventfd`, `timerfd`, `epoll`, `memfd` e AF_UNIX sostengono lo stack della sessione.

In namespace, mount e UTS sono reali e visibili in `/proc/<pid>/ns/{mnt,uts}`; il resto restituisce `EINVAL`/`ENOSYS` onesto finché non esista un bisogno reale. cgroup2 risiede in `kernel-fs/src/cgroup2`, con file, `cgroup.events` (`IN_MODIFY` sintetico, `DELETE_SELF`/`IGNORED`) e contabilità di CPU. Il sandbox usa seccomp BPF, file capability, ambient, securebits, permessi VFS e `openat2`; PID, utente, rete e IPC, `ptrace` e l'isolamento forte restano fuori dal minimo. ext4 senza journal lascia un rischio di power-cut che deve essere testato prima di promettere durabilità.

## Conclusioni

Memoria, processi e IPC dipendono da invarianti: pin e refcount esatti, page cache coerente con `mmap` e writeback, segnali con stato reale, pianificazione preemptiva con run queue e IPI, e attese associate alla risorsa. Le protezioni contano solo se si verificano, e la consistenza dipende dal journaling e da prove di interruzione. Il confronto mostra soluzioni diverse —coda globale contro run queue, domini temporali, `Vmo` unificato, async— e nessuna sostituisce la misurazione delle latenze e lo stress con più CPU. In Kavrion, il focus UP, i namespace parziali e l'assenza di journal o swap lasciano un debito esplicito in concorrenza, scalabilità e durabilità.

---

*Serie «La frontiera del nucleo»: [indice](../introduccion-y-metodo/) · precedente: [ABI, syscall e compatibilità — La frontiera del nucleo — III](../abi-syscalls-y-compatibilidad/) · successivo: [Sicurezza e isolamento — La frontiera del nucleo — V](../seguridad-y-aislamiento/).*
