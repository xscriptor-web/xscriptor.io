---
title: "Mémoire, processus et IPC — La frontière du noyau — IV"
description: "Étude de la mémoire physique et virtuelle, du page cache, des processus, des signaux, de l'ordonnancement, de l'IPC et des namespaces ; protections, limites et cas de Kavrion."
keywords: ["gestion de la mémoire", "pagination", "page cache", "processus et threads", "signaux", "ordonnancement CPU", "futex", "epoll", "AF_UNIX", "namespaces", "cgroups", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 4
categories: ["Technologie", "Recherche", "Systèmes d'exploitation", "Mémoire"]
image: "/images/blog/nucleo-frontera-4.webp"
---

# Mémoire, processus et IPC — La frontière du noyau — IV

## Résumé

Cette partie passe en revue les sous-systèmes qui soutiennent l'exécution des processus : allocateurs physiques et virtuels, tables de pages, VMAs, page cache, writeback et pression mémoire ; protections telles que W^X, SMEP/SMAP/UMIP, guard pages, fautes récupérables et KASLR/ASLR ; création de processus et de threads, chargement ELF, signaux et `siginfo` ; ordonnancement, synchronisation et IPC avec leurs règles de sémantique ; et namespaces, cgroups et sandbox. On compare Ferrite, Rux, Ferrix, Zinnia, Moss et d'autres noyaux, et on circonscrit le cas de Kavrion avec ses limites et valeurs observées. Données externes : instantané 2026-12-18 ; Kavrion : relevé 2026-12-20.

## 1. Mémoire physique : allocateur précoce, frames et heap

L'allocateur précoce réserve des pages pour les tables, les stacks et les structures minimales avec bump ou des listes physiques, et il est libéré lorsque l'allocateur de frames entre en service. Celui-ci opère sur des pages de 4 KiB et des blocs d'ordre supérieur : l'algorithme buddy divise et fusionne des blocs contigus, avec des listes par ordre et par zone (`DMA32` et `NORMAL` en x86_64 avec mémoire haute). Les pages par CPU réduisent la contention de locks ; Rux combine buddy, `pagesets` par CPU et allocation par zones, et Ferrite et Ferrix emploient buddy avec heap.

Sur les frames se construit le heap du noyau avec des caches de type slab/slub par taille ou par type. Les allocations doivent être faillibles : un échec de mémoire dans un chemin du noyau propage une erreur typée, il ne provoque pas de panique. Rux ajoute du slab avec `magazine` et documente des stacks de 16 KiB avec guard page ; Asterinas concentre la mémoire extensible dans `CortenMM`. Les objets volumineux nécessitent un heap maîtrisé : les stacks de noyau de Zinnia ont atteint ≥28 KiB et jusqu'à 128 KiB en débogage, ce qui illustre le risque des piles de grande taille.

## 2. Mémoire virtuelle : tables, VMAs et page cache

Chaque processus possède un espace d'adresses traduit par des tables à quatre niveaux en x86_64 (PML4, PDPT, PD et PT), avec des pages géantes de 2 MiB ou 1 GiB quand c'est utile. Le noyau partage sa propre moitié haute ou un direct map, et chaque mapping utilisateur est décrit par un VMA qui fixe plage, permissions, backing et politique de croissance. `brk`, `mmap`, `munmap`, `mprotect`, `mremap` et `madvise` modifient cet ensemble ; Ferrite organise les VMAs dans un arbre B.

La mémoire est allouée à la demande : le premier accès provoque un page fault qui installe le frame, et la copie sur écriture de `fork` partage des pages en lecture seule jusqu'à ce qu'une écriture les sépare. Les refcounts et les pins doivent être exacts : une page mappée, épinglée pour DMA ou intégrée au page cache ne peut pas être réclamée pendant son usage. Ferrix et vibeOS unifient mémoire anonyme, page cache, mémoire partagée et buffers DMA dans un objet `Vmo` ; Rux maintient un page cache global avec reverse mappings, `kswapd`, swap dans les PTE, huge pages, OOM et memory cgroup. Un pin incorrect corrompt silencieusement `mmap`, le page cache et le DMA.

## 3. Protections de mémoire et fautes récupérables

La politique de base est W^X : une page ne peut pas être à la fois inscriptible et exécutable, sauf pour un JIT qui gère explicitement le changement de permission dans une mémoire anonyme privée. Le direct map n'est pas mappé exécutable, le texte du noyau est en lecture seule et exécutable, et les données sont en lecture seule ou non exécutables. SMEP, SMAP, UMIP et NX empêchent le noyau d'exécuter ou de lire la mémoire utilisateur en dehors des routines de copie, qui valident plage et dépassement. Les guard pages séparent les stacks du noyau et les mappings critiques.

Une faute dans une copie depuis ou vers l'utilisateur doit renvoyer `-EFAULT` au processus et ne jamais faire tomber le noyau ; c'est la contrepartie du fait de ne pas faire confiance aux pointeurs utilisateur. KASLR et ASLR ne comptent que s'ils sont actifs et vérifiés contre le code en vigueur, pas pour une documentation ancienne. Ferrix documente une VM *higher-half* avec W^X et OchraOS fixe KASLR et W^X comme objectifs explicites ; ce sont des contrôles que l'on vérifie.

## 4. Page cache, writeback et cohérence

Le page cache indexe des pages de 4 KiB par `(inodo, offset)` et sert les lectures, `mmap`, `tmpfs` et la mémoire partagée. Une LRU globale avec bypass des lectures de grande taille décharge le streaming, et les watermarks de pages sales activent le writeback pour ne pas épuiser la mémoire. Un `tmpfs` partagé et inscriptible nécessite un writeback dans `munmap`, à la sortie du processus ou sur `msync` ; la cohérence entre `read`, `write`, `mmap` et `fsync` est un contrat de userspace.

Sous pression, reclaim expulse les pages propres, écrit les sales et, si elle existe, recourt au swap ; l'OOM killer agit quand il n'y a pas d'issue. Rux intègre kswapd, swap et OOM ; Ferrite et Ferrix maintiennent un reclaim de base et priorisent les filesystems avec replay. La durabilité dépend du filesystem : Ferrite utilise ext4 avec replay JBD2, Ferrix btrfs avec log tree et `btrfs check` après coupures, et Rux ext4 avec checksums et jbd2. Un ext4 sans journal laisse des métadonnées potentiellement incohérentes en cas de power-cut ; promettre la durabilité exige un journal ou une politique de récupération éprouvée.

## 5. Processus, threads, ELF et signaux

Un processus réunit un espace d'adresses, une table de descripteurs et des identifiants ; les threads partagent totalement ou partiellement ces ressources selon `clone`. `clone`/`clone3` acceptent `CLONE_VM`, `CLONE_FILES`, `CLONE_THREAD`, `CLONE_SIGHAND` et d'autres flags, avec `pidfd` ; `fork`, `vfork`, `execve`, `wait4`/`waitid` (y compris `P_PIDFD`) complètent le cycle. TLS utilise la base de segment du thread, et les identifiants et priorités peuvent être par processus ou par thread.
`execve` remplace l'image : ELF64 statique, PIE et static-PIE (`ET_DYN` avec bias), dynamique avec `PT_INTERP`, `auxv` complet et stack initial aligné. Les signaux standard et temps réel utilisent `siginfo`, `SA_SIGINFO`, `SA_ONSTACK`, `SA_RESTART`, une pile alternative, `rt_sigreturn`, `rt_sigqueueinfo`/`rt_tgsigqueueinfo`, `alarm`, `setitimer` et `signalfd`. Les masques et les signaux en attente sont par thread ; `/proc/<pid>/status` doit publier `SigPnd`, `ShdPnd`, `SigBlk`, `SigIgn` et `SigCgt` réels, dont dépendent systemd, journald, udev et NetworkManager. La livraison est autorisée par UID et capacités, et un signal interrompt un appel système bloquant avec `EINTR` ou le redémarre selon `SA_RESTART`.

## 6. Ordonnancement, temps et synchronisation

Sans préemption, une boucle en userspace bloque la machine. Un scheduler général combine des classes : stop, deadline (EDF/CBS) pour les échéances, temps réel FIFO/RR, fair de type EEVDF ou CFS et idle. Rux utilise une file globale avec cinq classes sans migration ; Ferrite utilise des run queues par CPU avec vol de travail, tickless et topologie hybride P/E ; Ferrix répartit des domaines Throughput, SoftRt et HardRt, avec changement en point de quiescence et vol uniquement sur Throughput ; Moss porte EEVDF sur UP et SMP avec IPIs.

En SMP, il faut des run queues, de l'équilibrage, de l'affinité, de la migration, des IPIs de reschedule et du TLB shootdown ; sans ces pièces, un design étiqueté SMP se comporte comme UP sous charge. La synchronisation distingue les spinlocks pour les sections courtes, les mutex et sémaphores pour les chemins bloquables, `futex` avec héritage de priorité, et RCU ou seqlocks pour les lectures fréquentes. Rux encode les clés de lock, les timers typés et le per-CPU dans des types ; Ferrite utilise lockdep à l'exécution ; Moss interdit par les types de conserver un spinlock à travers `.await` ; Loom et SPIN modélisent les primitives.

L'évaluation mesure la latence de `pick`, la rétention du lock de runqueue, le changement de contexte, la latence de réveil et `cyclictest` p99 avec 1, 4, 8 ou 24 CPUs. Comme référence mesurée, Rux publie un `pick` de 89–98 ns, une rétention de lock de 241–273 ns et un changement de contexte de 1,23 µs ; les chiffres d'autrui servent à concevoir sa propre mesure. Le temps s'appuie sur TSC calibré, HPET ou LAPIC, avec des timers par échéance et un `nanosleep` réel.

## 7. IPC et mécanismes d'attente

| Mécanisme | Sémantique clé | Erreurs fréquentes |
|---|---|---|
| Pipes et FIFOs | `pipe2`, `O_NONBLOCK`, `O_RDWR` ; EOF, `EPIPE` | Ne pas réveiller à la fermeture de l'autre extrémité ; oublier `O_RDWR` de `dm-event` |
| `futex` | Attente et réveil, PI, robust list | Perte de wakeup ou spurious wake mal traités ; base de glibc et des compositeurs |
| `eventfd`, `timerfd`, `signalfd` | Compteur, échéance et masque intégrés avec `poll`/`epoll` | Nécessaires à libwayland, GLib, systemd et Qt |
| `epoll`/`poll` | Niveau et edge (`EPOLLET`, `EPOLLONESHOT`) | Réveils excessifs par activité étrangère ; ne pas se réveiller sur signal ou fermeture |
| `memfd_create` | Mémoire anonyme partagée avec sealing | Sealing superficiel ; utilisé par `wl_shm` et D-Bus |
| AF_UNIX | Stream, datagram, seqpacket, sockets abstraits | `SCM_RIGHTS` doit partager l'objet réel, pas dupliquer le numéro |
| Netlink | `ROUTE`, `GENERIC`, uevent ; ACK et dumps | `nlmsg_pid` et padding incorrects cassent iproute2 |

Les complétions d'opérations bloquantes doivent être associées à la ressource logique — le leader du groupe de threads — et non au thread qui a appelé ; de cette invariante dépendent `poll`, `epoll` et les deadlines. En AF_UNIX, `SO_PASSCRED`, `SO_PEERCRED` et `SO_PASSPIDFD` sont critiques pour D-Bus et systemd, et `SIOCOUTQ` ne peut pas renvoyer `ENOTTY`. Les descripteurs dupliqués partagent l'objet sous-jacent ; `SCM_RIGHTS` transfère une référence à cet objet, ainsi fermer l'émetteur n'invalide pas le descripteur reçu.

## 8. Namespaces, cgroups et sandbox

Les namespaces isolent des vues du système : montage, UTS, PID, réseau, IPC, utilisateur, cgroup et temps, visibles dans `/proc/<pid>/ns/*` et manipulables avec `unshare`/`setns`. Le namespace de montage gère la propagation ; celui de PID transforme son init en reaper ; celui de réseau apporte interfaces et veth ; celui d'utilisateur mappe UID et GID. cgroup2 unifie la hiérarchie en contrôleurs de CPU, mémoire, PIDs et E/S, avec fichiers de contrôle et délégation. Un changement dans `procs`, `threads` ou `freeze` émet un `IN_MODIFY` synthétique, et `rmdir` produit `DELETE_SELF`/`IGNORED`.

Le sandbox combine seccomp BPF, capacités et `securebits`, file capabilities, permissions VFS (`noexec`, `nodev`, `nosymfollow`), `openat2` avec `RESOLVE_*`, chroot et isolation des périphériques par IOMMU. La leçon de Ferrix est de concevoir les namespaces dès le départ ; ajouter des tables globales sans ce plan oblige à les tracer ensuite. Rux intègre memory cgroup et DragonOS couvre namespaces, netns et veth, tandis qu'Asterinas valide overlay et virtio-fs avec xfstests.

## 9. Étude de cas : Kavrion, limites et valeurs observées

Kavrion documente des limites explicites par processus et par objet, revues par rapport au code en vigueur car la documentation ancienne diffère :

| Paramètre | Valeur actuelle ou documentée |
|---|---|
| Région haute utilisateur | 1 GiB dans le code actuel (documentation ancienne : 256 MiB) |
| `MAX_VMAS` | 1024 (documentation ancienne : 256) |
| Processus et descripteurs | 2048 processus ; 4096 descripteurs par processus |
| Longueur de chemin | 4 KiB |
| Heap UEFI | 512 MiB dans l'évolution récente (conception initiale : arène fixe de 64 MiB) |
| Page cache global | 4096 pages = 16 MiB par défaut ; bypass des lectures ≥128 KiB |
| Caches ext4 | `dir_cache` LRU de 16.384 entrées ; read-ahead de 8 blocs/32 KiB ; block cache de 2 MiB |

La mémoire physique utilise buddy avec des ordres 0..10 (4 KiB..4 MiB), des zones `DMA32`/`NORMAL` et un heap slab/slub-like avec des allocations faillibles ; la mémoire virtuelle, des tables à quatre niveaux avec huge pages de 2 MiB/1 GiB, des VMAs avec permissions, COW et demand paging. Le page cache global utilise une LRU avec `BTreeSet<(last_used, Key)>` de coût `O(log n)` ; `tmpfs` soutient `MAP_SHARED|PROT_WRITE` avec pins, PTEs partagées et writeback dans `munmap`, à la sortie ou sur `msync`. Le `brk` shrink libère les pages entièrement libres, correction nécessaire après un cas de corruption du heap dans PID 1, et `mremap` couvre la dépendance de Mesa et LLVM. Protections : W^X, direct map non exécutable, SMEP/SMAP/UMIP/NX, guard pages et fautes récupérables ; KASLR/ASLR, à vérifier contre le code. Reclaim et OOM sont basiques ; swap et politiques avancées restent hors du MVP.

Le focus historique du scheduler est UP (`-smp 1`) avec un ordonnancement fair préemptif ; la base admet SMP et APs, mais le scheduler multi-CPU mature, les IPIs, le TLB shootdown et RCU restent une dette. TSC est calibré contre PIT et lisible avec les interruptions désactivées, avec calibration LAPIC et timers POSIX et `nanosleep` réels. Comme référence, `getpid` a été mesuré à ~0,66 µs dans QEMU face à un objectif de <1 µs, et `cyclictest` p99 <1 ms dans QEMU est un objectif de conception. Les opérations en attente de console, `poll`/`epoll` et deadlines sont indexées par le slot du leader du groupe (`resource_slot_for`) : les associer au thread appelant provoquait des crashes de GLib et NetworkManager et de faux `POLLNVAL`. Des changements dans `process/pending/{complete,deadline}.rs` exigent des tests de régression. `PipeDual` couvre `O_RDWR` pour `dm-event` ; `signalfd`, `eventfd`, `timerfd`, `epoll`, `memfd` et AF_UNIX soutiennent la pile de session.

En namespaces, montage et UTS sont réels et visibles dans `/proc/<pid>/ns/{mnt,uts}` ; le reste renvoie `EINVAL`/`ENOSYS` honnête jusqu'à ce qu'un besoin réel existe. cgroup2 réside dans `kernel-fs/src/cgroup2`, avec fichiers, `cgroup.events` (`IN_MODIFY` synthétique, `DELETE_SELF`/`IGNORED`) et comptabilité CPU. Le sandbox utilise seccomp BPF, file capabilities, ambient, securebits, permissions VFS et `openat2` ; PID, utilisateur, réseau et IPC, `ptrace` et l'isolation forte restent hors du minimum. ext4 sans journal laisse un risque de power-cut qui doit être éprouvé avant de promettre la durabilité.

## Conclusions

La mémoire, les processus et l'IPC dépendent d'invariants : pins et refcounts exacts, page cache cohérent avec `mmap` et le writeback, signaux avec un état réel, ordonnancement préemptif avec run queues et IPIs, et attentes associées à la ressource. Les protections ne comptent que si elles sont vérifiées, et la cohérence dépend du journaling et de tests de coupure. La comparaison montre des solutions différentes — file globale face aux run queues, domaines temporels, `Vmo` unifié, async — et aucune ne remplace la mesure des latences et le stress avec plusieurs CPUs. Dans Kavrion, le focus UP, les namespaces partiels et l'absence de journal ou de swap laissent une dette explicite en concurrence, en montée en charge et en durabilité.

---

*Série « La frontière du noyau » : [index](../introduccion-y-metodo/) · précédent : [ABI, appels système et compatibilité — La frontière du noyau — III](../abi-syscalls-y-compatibilidad/) · suivant : [Sécurité et isolation — La frontière du noyau — V](../seguridad-y-aislamiento/).*
