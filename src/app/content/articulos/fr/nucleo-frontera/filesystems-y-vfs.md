---
title: "Systèmes de fichiers et VFS — La frontière du noyau — VI"
description: "Étude du VFS, de la résolution de chemins, des montages, d'ext4, tmpfs, overlay, du page cache, des permissions, de la cohérence et des notifications, avec comparaison entre noyaux et cas Kavrion."
keywords: ["VFS", "résolution de chemins", "montages", "openat2", "ext4", "journaling", "tmpfs", "overlayfs", "page cache", "xattrs", "inotify", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 6
categories: ["Technologie", "Recherche", "Systèmes d'exploitation", "Systèmes de fichiers"]
image: "/images/blog/nucleo-frontera-6.webp"
---

# Systèmes de fichiers et VFS — La frontière du noyau — VI

## Résumé

Cette partie étudie le VFS et ses objets, la résolution de chemins et ses contrôles d'évasion, l'API de montage classique et la nouvelle API par descripteurs, les namespaces de montage et la propagation. Elle passe en revue les familles de systèmes de fichiers (ext4, tmpfs, devfs/devpts, procfs, sysfs, cgroup2, overlay, 9p, vfat), la cohérence et le journaling en cas de coupure, le page cache et le writeback, les permissions, les xattrs, les notifications et l'observabilité. On compare Ferrix, Ferrite, Rux, Zinnia, Asterinas et d'autres noyaux (instantané 2026-12-18), avec une étude de cas circonscrite sur Kavrion (relevé 2026-12-20).

## 1. Objets du VFS et contrat d'opérations

Le VFS sépare les noms du stockage et coordonne la résolution de chemins, les permissions, les montages empilés et `bind`, le page cache, `mmap`, les locks (`flock`, POSIX/OFD), `fsync`/`sync`, `statfs` et les notifications. Il concentre les détails d'ABI (`statx`, flags `O_*`, `errno`, types de dentry, `renameat2`, xattrs), ainsi une défaillance du VFS s'observe comme une incompatibilité de userspace.

| Objet | Responsabilité |
|---|---|
| Superbloc / montage | filesystem monté, options, identité et cycle de vie |
| Inode | métadonnées, type, permissions, taille et opérations |
| Dentry | entrée de répertoire et cache de résolution des noms |
| File | instance ouverte : inode, offset, flags et mode d'accès |
| Mount | relation entre point de montage, racine du FS et table de montages |
| Path | résultat de résolution avec protection contre les évasions |

Linux et les noyaux POSIX utilisent inode, dentry, file et superbloc avec des tables de descripteurs ; les modèles de handles avec droits (Ferrix avec neuf objets, Scarlet) réutilisent des objets communs entre ABI. Ferrix et vibeOS unifient mémoire anonyme, page cache, shm et DMA dans un `Vmo` ; Rux utilise un path walk presque sans locks et des dentries négatives ; Zinnia organise le VFS de manière modulaire.

## 2. Résolution de chemins et sécurité du path walk

La résolution parcourt le path composant par composant, applique `.` et `..`, développe les symlinks avec un compteur de sauts et traverse les points de montage. Les limites de longueur (4 KiB dans la configuration actuelle de Kavrion, comme `PATH_MAX` sous Linux) et de profondeur bornent le coût et la récursion. `O_NOFOLLOW` rejette un symlink final, `O_PATH` obtient un descripteur pour des opérations de chemin sans ouvrir le fichier et `openat2` admet `RESOLVE_*` (`BENEATH`, `IN_ROOT`, `NO_SYMLINKS`, `NO_MAGICLINKS`, `NO_XDEV`, `CACHED` sous Linux) pour confiner la résolution ou interdire les sauts. On vérifie les évasions de `chroot` ou de namespace, et les symlinks magiques (`/proc/<pid>/ns/*`, `/proc/self/fd/*`) exigent de la prudence avec `O_NOFOLLOW` et `readlink`.

Le cache de noms combine performance et correction. Rux utilise un path walk presque sans locks avec des réclamations typées (`WalkClaim`) dans des bancs de lecteurs par CPU, la publication d'un autre banc par les écrivains et une libération différée ; les dentries négatives sont mémorisées par rapport à la génération du parent. Kavrion maintient un `dir_cache` par montage (LRU de 16.384 entrées, `Hit`/`Absent`) invalidé dans `create`, `mkdir`, `unlink`, `rmdir`, `symlink`, `hard_link` et `rename`, et un `inode_cache` avec `Weak<InodeSlot>`. Chaque mutation doit invalider les entrées concernées ; une défaillance produit des erreurs intermittentes. Ferrite utilise dcache et des callbacks d'`epoll` ; Zinnia a rencontré des frictions avec `dyn Trait`/vtables et la mutabilité intérieure.

## 3. Montages, nouvelle API et namespaces

L'API classique repose sur `mount(2)` et `umount2` : `bind` et `bind` récursif, `remount`, `move`, *overmount* et *detach* avec `MNT_DETACH` ; `pivot_root` et `chroot` changent la racine. La nouvelle API remplace les noms par des descripteurs : `fsopen` ouvre le contexte du filesystem, `fsconfig` fixe les options, `fsmount` crée un montage détaché, `move_mount` le joint à l'arbre, et `open_tree`, `fspick` et `mount_setattr` clonent, sélectionnent et modifient des attributs sans courses avec le nom. systemd et les conteneurs exigent au moins `tmpfs`, `sysfs`, `proc`, `ext4`, `overlay` et `cgroup2`, et `/proc/self/mountinfo` avec des IDs cohérents avec `statx`, des options et de la propagation. Les pseudo-systèmes de fichiers ne doivent pas être forcés en lecture seule si systemd a besoin d'écrire ; `statx` doit rapporter `STATX_ATTR_MOUNT_ROOT` et des `st_dev`/`st_rdev` cohérents.

Les namespaces de montage (`unshare(CLONE_NEWNS)`, `setns`) isolent l'arbre par processus et sont visibles dans `/proc/<pid>/ns/mnt` ; la propagation `shared`, `slave`, `private` et `unbindable` relève d'une maturité avancée et, si elle manque, une erreur honnête est renvoyée. Ferrix a conçu les namespaces dès le départ ; Asterinas implémente la propagation, la nouvelle API, overlayfs et virtio-fs avec xfstests. Kavrion couvre le montage classique et `fsopen`/`fsconfig`/`fsmount`/`move_mount`, avec `open_tree`/`fspick`/`mount_setattr` selon le code, des namespaces mnt/UTS réels et les autres avec `EINVAL`/`ENOSYS` ; `open_tree_attr` (467) est bénin non implémenté et la propagation reste en suspens.

## 4. Familles de systèmes de fichiers

| FS | Fonction | Notes et comparaison |
|---|---|---|
| ext4 | disque, journal optionnel | extent trees, xattrs/ACL, `fsync` ; Ferrite et Rux avec JBD2 ; Rux avec htree et checksums |
| tmpfs | fichiers en mémoire | shm, `/tmp`, `/run` ; cohérent avec `mmap` et le writeback |
| devfs / devpts | nœuds et PTYs | `/dev` et PTYs UNIX98 ; udev dépend de sysfs et d'`uevent` |
| procfs / sysfs | interface noyau-userspace | `/proc/<pid>`, `mountinfo`, `ns` ; bus, classes et `uevent` |
| cgroup2 | contrôle et comptabilité | fichiers de contrôle, événements, comptabilité CPU |
| overlay | RO + couche supérieure RW | `copy-up`, whiteouts, xattrs, cohérence du page cache |
| 9p | partage par virtio | laboratoire et hôte, RO/RW |
| vfat | FAT32 pour l'ESP | mises à jour de démarrage |
| btrfs / LUKS | COW et chiffrement | Ferrix btrfs RW en ring 3 ; LUKS hors du MVP |

Les pseudo-systèmes de fichiers sont une surface d'ABI : udev, logind, NetworkManager et systemd lisent et écrivent sysfs, procfs et cgroup2, et leurs attributs et permissions importent autant que ceux d'un FS de disque. Overlay démarre un live sans modifier le support (base RO sur tmpfs/erofs/squashfs et couche supérieure inscriptible), mais la persistance réelle exige un périphérique inscriptible et une récupération éprouvée ; ses tests sont la création, la modification et la suppression dans la couche supérieure, le renommage entre couches, les hardlinks, les permissions, les xattrs, les montages imbriqués et xfstests. vfat couvre l'ESP et les mises à jour de KBI.

Ferrix démontre btrfs RW depuis un pilote de disque en ring 3 avec replay du log tree et `btrfs check` après des centaines de coupures de QEMU ; Ferrite couvre ext4 avec JBD2, FAT32 et tmpfs/procfs/sysfs ; Rux, ext4 avec htree, checksums et jbd2 ; Asterinas, overlayfs et virtio-fs avec xfstests ; DragonOS inclut FUSE.

## 5. Cohérence, journaling et ext4-ro

Le journaling enregistre les transactions de métadonnées dans un log avant de les appliquer, de sorte qu'après une coupure le replay récupère les transactions confirmées et écarte les incomplètes ; JBD2 est le mécanisme d'ext4. Sans journal, les écritures de métadonnées ne sont pas atomiques et un power-cut peut laisser le FS incohérent : c'est une décision de périmètre, pas une propriété de production. La durabilité se démontre expérimentalement : tuer QEMU à des moments aléatoires pendant des écritures et vérifier `e2fsck` et le montage, vérifier `fsync` des fichiers et répertoires, vérifier l'atomicité et la visibilité de `rename` après la coupure et, s'il y a un journal, éprouver le replay. Des outils externes (`e2fsck`, `btrfs check`, `xfs_io`) servent d'oracle indépendant.

Ferrite implémente ext4 avec replay JBD2 ; Rux utilise ext4 avec extent trees, htree, checksums et jbd2 et le soumet à xfstests ; Ferrix utilise btrfs avec replay du log tree et vérification avec `btrfs check` après des centaines de coupures de QEMU ; Asterinas emploie xfstests pour overlayfs et virtio-fs. Kavrion sépare `libs/ext4-ro`, un parseur pur testable sur hôte (`readdir_inode(ino)`, lecture/écriture bornée, sans dépendances de noyau), qui ne remplace pas les tests de l'ext4 RW ; son ext4 sans journal est détaillé dans l'étude de cas.

## 6. Page cache, mmap et writeback

Le page cache indexe des pages de 4 KiB par `(inodo, offset)` et sert `read`, `write`, `mmap`, `tmpfs` et la mémoire partagée. Une écriture dans `tmpfs` ou dans un fichier mappé doit être visible de `read` et des autres mappings, et `msync`/`munmap` doivent respecter le contrat. Les buffers DMA ou mappings de périphérique épinglent des pages non réclamables ; sous pression, les pages propres sont écartées et les sales écrites ou retenues. Les watermarks d'écriture sale et le writeback évitent d'épuiser la mémoire, et les caches de métadonnées (dentries et inodes) dominent le démarrage dans les systèmes à milliers de fichiers : leur invalidation importe autant que leur taux de réussite.

Ferrix et vibeOS unifient mémoire anonyme, page cache, shm et DMA dans un `Vmo` : un pilote de bloc remplit le même objet que sert le page cache, sans copies. Rux maintient un page cache global avec LRU, reverse mappings, `kswapd`, swap dans les PTE, huge pages, OOM et memory cgroup. Dans Kavrion, le page cache global utilise une LRU `BTreeSet<(last_used, Key)>` (`O(log n)`), 4096 pages (16 MiB) et un bypass des lectures ≥128 KiB ; `tmpfs` supporte `MAP_SHARED|PROT_WRITE` avec pins, PTEs partagées et writeback dans `munmap`, à la sortie ou sur `msync`.

## 7. Permissions, xattrs, locks et notifications

Les permissions sont vérifiées au point d'usage et pas seulement à l'ouverture : lecture, écriture et exécution, propriétaire/groupe/autres, capacités, `setuid`/`setgid`, *sticky bit* et flags de montage (`ro`, `nosuid`, `nodev`, `noexec`, `nosymfollow`). Les xattrs (`getxattr`/`setxattr`/`listxattr`/`removexattr`) transportent `security.capability` pour les file capabilities et les ACL POSIX ; udev et logind dépendent du fait que ACL et xattrs soient complets aux points qu'ils utilisent. Les locks (`flock`, POSIX/OFD) ont besoin d'une clé d'inode stable pour les fichiers non réguliers (`/dev/console`, FIFOs, chardevs), et un FIFO ouvert en `O_RDWR` (`PipeDual`) est nécessaire pour `dm-event`.

Les notifications s'appuient sur un `inotify` réel, avec clé `(fs_id, ino)` et la sémantique de `CLOSE_WRITE`, `MOVED_FROM`/`MOVED_TO`, `DELETE_SELF` et `IGNORED`, utilisé par les éditeurs, les gestionnaires de fichiers et les alternatives à udev. `cgroup2` synthétise `IN_MODIFY` sur les changements de `procs`, `threads` et `freeze`, et `DELETE_SELF`/`IGNORED` sur `rmdir` ; `fanotify` reste hors du MVP. L'intégration avec `poll`/`epoll` doit se réveiller quand un événement arrive, que l'extrémité se ferme ou que la ressource change.

## 8. Observabilité, tests et lacunes

L'observabilité commence dans les logs du noyau en série (`kernel: enosys`, `panic`, `oops`, `I/O error`, `corrupt`, `failed`) et se poursuit dans l'invité avec `mount`, `findmnt`, `df`, `stat`, `lsattr`, `getfattr`, `fsck.ext4` (hors ligne uniquement), `dmesg` et `journalctl -k`. Les tests hôtes couvrent parseurs, extents, checksums et structures on-disk (`cargo test -p kernel-fs --offline`, `cargo test -p ext4-ro --offline`) ; les smokes couvrent `fsmeta`, `9p`, `nvme`, `virtio`, partitions, persistance, overlay, `filemap` et PTY. Le niveau suivant est la traçabilité (tracefs, kallsyms, kprobes, sysrq, wchan, détecteurs de lockup) et le fuzzing on-disk.

Les lacunes typiques sont les suites différentielles (`xfstests`, LTP de FS), les tests de power-cut et de corruption contrôlée, la propagation et l'API nouvelle complètes, les ACL/xattrs complets, vfat en runtime et les politiques fines de reclaim, swap et comptabilité.

## 9. Étude de cas : Kavrion et X

| FS | État | Notes |
|---|---|---|
| ext4 | RW, sans journal | extent trees, symlinks, xattrs/ACL/`security.capability`, `fsync`/`statfs`, `mknod` ; persistance vérifiée dans QEMU |
| tmpfs | RW | `MAP_SHARED` inscriptible avec pins et PTEs partagées, writeback dans `munmap`/sortie/`msync`, sans plafond fixe de 64 MiB |
| devfs / devpts | RW | nœuds bloc/caractère, symlinks, `/dev/tty0`, `/dev/null`, `/dev/zero`, `/dev/random` ; PTYs UNIX98 |
| procfs / sysfs | dynamiques | `/proc/<pid>`, `self`, `fdinfo`, `maps`, `mountinfo`, `ns`, `sys/kernel` ; bus/classes, `uevent` et hooks cgroup2 |
| cgroup2 | partiel/mûr | fichiers de contrôle, `cgroup.events` synthétique, comptabilité CPU ; stats et contrôleurs en évolution |
| overlay | disponible | persistance et live ; tests de copy-up, whiteouts et xattrs manquants |
| 9p (virtio) | RO/RW | client sur virtio ; laboratoire et hôte |
| vfat | pilote pour ESP | sans montage en runtime dans le noyau historique |
| btrfs / LUKS | hors du MVP | ne pas les promettre sans conception et tests de crash |

L'ext4 de Kavrion est la racine du MVP et fonctionne sans journal ; il conserve uid/gid/mode/times/nlink, xattrs/ACL/`security.capability`, `mknod`, `fsync`/`sync` et `statfs`, avec une persistance vérifiée dans QEMU. Il utilise un `dir_cache` LRU de 16.384 entrées (`Hit`/`Absent`) invalidé dans `create`, `mkdir`, `unlink`, `rmdir`, `symlink`, `hard_link` et `rename`, un `inode_cache` avec `Weak<InodeSlot>`, `MountContext` dans `inode.rs`, un read-ahead de 8 blocs (32 KiB) et un block cache de 2 MiB. Ses mesures locales ont fait passer `stat /usr/bin/ls` de 1,004 à 0,068 ms et `scandir+stat /usr/bin` de 1.365,6 à 186,7 ms. L'overlay est utilisé pour la persistance et le live (base en lecture seule et couche supérieure inscriptible), avec copy-up, whiteouts, xattrs et cohérence du page cache comme zones à tester ; sur tmpfs/erofs/squashfs, il démarre sans modifier le support, mais la persistance réelle nécessite un périphérique inscriptible et une récupération éprouvée.

Lacunes déclarées : (1) ext4 avec journal JBD2 ou politique de récupération ; (2) xfstests/LTP de FS locaux pour VFS, ext4, overlay, tmpfs et xattrs ; (3) tests de power-cut et de corruption contrôlée ; (4) propagation de montages et API nouvelle complète (`open_tree`, `move_mount`, `mount_setattr`) ; (5) ACL/xattr complets pour udev/logind/journald ; (6) FAT32/vfat en runtime pour `x kernel list` et mises à jour de KBI ; (7) reclaim fin, swap et comptabilité mémoire.

## Conclusions

Le VFS et les filesystems concentrent une bonne partie de la compatibilité observable : chemins sans évasions, montages à sémantique précise, cohérence entre page cache, `mmap` et writeback, permissions au point d'usage et notifications réelles. La durabilité se démontre par le journaling et des tests de power-cut, pas par la présence d'un filesystem dans la table des supports ; Ferrix, Ferrite, Rux et Asterinas illustrent des niveaux différents de cette preuve. Dans Kavrion, ext4 sans journal, overlay sans tests de copy-up, API de montage incomplète et lacunes d'xattrs et de reclaim délimitent un MVP fonctionnel qui ne promet pas encore de durabilité de production.

---

*Série « La frontière du noyau » : [index](../introduccion-y-metodo/) · précédent : [Sécurité et isolation — La frontière du noyau — V](../seguridad-y-aislamiento/) · suivant : [Réseau, pilotes et matériel — La frontière du noyau — VII](../red-drivers-y-hardware/).*
