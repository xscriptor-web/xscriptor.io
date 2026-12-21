---
title: "État de l'art : noyaux Rust — La frontière du noyau — XI"
description: "Revue de 25 noyaux Rust avec ABI Linux ou bureau propre : matrice comparative, leçons de Ferrix, Ferrite, Rux, Zinnia et Asterinas, checklist Wayland et écarts ouverts."
keywords: ["noyaux Rust", "ABI Linux", "Wayland", "DRM/KMS", "framekernel", "micronoyau", "vérification formelle", "IOMMU", "LTP", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 11
categories: ["Technologie", "Recherche", "Noyaux Rust", "État de l'art"]
image: "/images/blog/nucleo-frontera-11.webp"
---

# État de l'art : noyaux Rust — La frontière du noyau — XI

## Résumé

Cette partie examine quels noyaux Rust implémentent une ABI de userspace Linux et/ou exécutent un vrai bureau, en particulier Wayland, et quelles décisions méritent d'être étudiées ou évitées. Avec un instantané du 2026-12-18, elle compare 25 projets et Kavrion/X comme un projet parmi d'autres, synthétise les leçons des principaux et accumule une checklist Wayland en quatre couches.

## 1. Question de recherche, découpage et critères

La revue croise deux axes : la compatibilité d'ABI de userspace (sous-ensemble Linux, ABI Linux comme spécification, ABI propre ou multi-ABI) et la capacité de bureau (compositeur Wayland propre, client stock sur DRM, X11, framebuffer ou aucun).

Les données sont un instantané du 2026-12-18 de dépôts et pages publics ; licences, étoiles et état changent. Aucun noyau tiers n'a été exécuté : leurs affirmations sont celles de leurs sources (code, documentation, article ATC'25 d'Asterinas, blog de Zinnia du 2026-10-21). Les étoiles de cette date — ~5.218 pour Asterinas, 0 pour KontsnorOS, FreeTNU et Lynux — n'indiquent que l'activité.

## 2. Matrice comparative

| Projet | Licence | Style | ABI | Userland | Bureau / Wayland | Meilleure leçon |
|---|---|---|---|---|---|---|
| **Ferrix** | MIT | Monolithique ; pilotes ring 3 IOMMU | Sous-ensemble Linux/glibc | Propre/Debian ; btrfs ; A/B | `hyprix` Wayland, `yserver` X11, GPU ring 3 | Compositeur userspace ; pilotes redémarrables |
| **Ferrite** | MIT | `no_std` x86_64, UEFI, vDSO | ABI Linux x86_64 (glibc/musl) | Arch/AUR avec PKGBUILDs | `labwc` + wlroots ; DRM/KMS/GEM, syncobj, NVIDIA | Recette DRM/KMS/GEM ; ABI différentielle ; matériel sûr |
| **Rux** | MIT | Monolithique Rust multi-architecture | ABI Linux spécifiée : 349 appels système | Ubuntu 22.04/24.04 GNOME Wayland ; OpenHarmony | GNOME Wayland x86_64/riscv64 | LTP, `unsafe` 1,16 % avec verrou, divergences |
| **Zinnia (Rust)** | BSD-3-Clause | Monolithique modulaire ; pilotes ELF en initrd | POSIX + Linux/BSD | Bootstrap Void/xbps | Weston + XFCE en QEMU et ThinkPad E14 G7 | Wayland/X11 réel ; coûts de toolchain |
| **Asterinas** | MPL-2.0 | Framekernel OSTD + services sûrs | 240+ appels système ; sans modules Linux | AsterNixOS ; self-host Nix/QEMU | `aster-drm` : GEM dumb, KMS, Xorg modesetting ; Wayland et dma-buf ouverts | Framekernel, périphérique typé, overlayfs, OSDK |
| **Scarlet** | MIT | Noyau Rust + modules ; hyperviseur SHV | Multi-ABI : native, Linux partielle, Android, xv6 | Debian AArch64 ; conteneurs OCI | SWS propre + `wayland-bridge` userspace | ABI sur objets communs ; pont isolé |
| **justOS** | GPL-3.0 | Monolithique Rust ; FS/GUI propres | ABI Linux traduite + Wine | Debian/JustFS (glibc, GTK3, Firefox) | Bureau CPU propre ; client Wayland stock | `wl-test` + capture ; A/B 24 MiB |
| **StarryOS** | Apache-2.0 | Monolithique sur ArceOS | Compatible Linux via ArceOS | Rootfs Alpine | Xorg + fbdev + evdev + dwm | Sous-systèmes en crates ; rootfs Alpine |
| **SaeOS** | AGPL-3.0-only | Rust expérimental x86_64 | Suffisant pour Sway/foot | Image propre avec libc++, Sway | Sway + foot, virtio-gpu logiciel, multi-VT | Recette minimale Wayland logiciel ; licence AGPL |
| **DragonOS** | GPL-2.0 | Rust pour cloud/sandbox | ABI Linux ; rootfs Ubuntu 24.04 | Ubuntu 24.04 ; Docker/Cube Sandbox | Seulement framebuffer/fbcon | Ampleur cloud (namespaces, cgroup2, seccomp, eBPF, nftables) |
| **KontsnorOS** | GPL-3.0 | Rust POSIX/ABI Linux | 150+ appels système ; primitives Wine | Arch/Alpine ; conteneurs | Framebuffer VRAM/fbdoom | Arch démarre avec ~150 appels système ; sans DRM/Wayland |
| **OchraOS** | GPL-2.0-only (noyau ; SPDX mixte) | Framekernel x86_64 UEFI, SMP, KASLR | Cible Linux 6.12 | Arch planifié ; A/B EROFS | OchraWM propre planifié | Proche de Kavrion ; feuille de route honnête ; licence à revoir |
| **FreeTNU** | BSD-2-Clause | Unix-like Rust x86_64 | ABI propre | tsh, coreutils, tpkg, sysinstall | X11 fonctionne ; Plasma Wayland bloqué | Checklist noyau pour Plasma Wayland |
| **Moss** | MIT | Noyau Rust asynchrone AArch64 | ABI Linux AArch64, 109 appels système | Arch AArch64, Alpine | Aucun | `async fn`, `.interruptable()`, EEVDF SMP, 230+ tests |
| **Kerla / FTL** | Incertaine (à vérifier) | Kerla : Rust ABI Linux ; FTL : noyau minimal + couche OS | Compatibilité Linux | Initramfs/Docker ; conteneurs/unikernels | Aucun | FTL sépare la compatibilité Linux en userspace |
| **Redox** | MIT | Micronoyau Rust | ABI propre + relibc | Userland propre, COSMIC, pkgutils | Orbital (pas Wayland) | Coût des pilotes/userspace en micronoyau |
| **vibeOS** | MIT | Monolithique AArch64 sans dépendances | ABI propre avec handles/droits | Userland propre (~259k lignes) | Compositeur propre avec damage tracking | Noyau 739 KiB ; modèle d'objets propre ; tests de pixel/entrée |
| **Nyx** | Apache-2.0 | OS Rust x86_64 sur portable réel | ABI propre | Userland propre | Meridian + GPU Intel Gen9 propre | Coût réel du GPU/Wi-Fi sur matériel physique |
| **Lynux** | Sans licence | Noyau Rust x86_64 | ABI Linux ; ext4, SMP | Ubuntu + serveur | Aucun | Ne pas copier ; idées de tests différentiels |
| **rukernel** | GPL-2.0 | Framekernel Rust planifié | Spécification Linux 7.3 générée | — | Feuille de route | ABI comme données, oracle différentiel, Verus, budget TCB |
| **FluOS** | Apache-2.0 | Noyau Rust x86_64 | ABI Linux pour statiques musl (~100 appels système) | zsh/oh-my-zsh/starship | Console framebuffer | Surface ABI minimale |
| **IRON OS** | GPL-3.0 | Noyau Rust x86_64/x86-32/AArch64 | ABI Linux pour binaires | Runtime/shell/browser propres | `iron-desktop`, pas Wayland | Bureau propre face à l'écosystème |
| **Rabbit** | GPL-2.0 | Noyau Rust x86_64 | Exécute des binaires Linux | Runtime propre | Sans bureau | Approche sandbox/application |
| **qunix** | Apache-2.0 | Monolithique Rust M0 | ABI Linux planifiée | Planifié | Aucun | Pilotes Linux isolés en userspace avec IOMMU |
| **Trames runtime** | GPL-3.0 | Couche noyau/OS en userspace sur d'autres OS | Appels système Linux en userspace | Runtime partagé | Services Wayland/Vulkan/média userspace | Architecture alternative, pas bare metal |
| **Kavrion/X** | GPL-3.0-or-later/commercial | Framekernel Rust ; `unsafe` dans `kernel-core`/arch | ABI Linux x86_64 ; sans KABI | Arch/X avec xpm/politique/xinstall/ISO | Smoke Wayland (DRM/KMS, evdev, llvmpipe), sans bureau complet | TCB circonscrit, empaquetage natif ; DRM moins mature |

## 3. Leçons des projets de premier plan

### 3.1 Ferrix : personnalité Linux et pilotes isolés

Ferrix est un noyau monolithique Rust avec un démarrage 0–12 vérifié sur x86_64, AArch64 et ARMv7-A et une ABI native de handles (`Vmo`, `Channel`, `Port`, `Job`). Les pilotes tournent en ring 3 : `devmgr` lance chacun comme un processus avec `IoMapping` par BAR, `Interrupt` liée à `Port`, `Vmo` pour le DMA avec IOMMU obligatoire et `Channel` vers le noyau ; le chemin de données utilise des anneaux partagés, pas d'IPC par requête, et les `Job` permettent de redémarrer un pilote bloqué. `hyprix` est un compositeur Wayland userspace avec une configuration de style Hyprland, `yserver` couvre X11 pour Steam/Proton, et btrfs RW en ring 3 est vérifié avec `btrfs check` après des centaines de coupures de QEMU. Leçon : compositeur en userspace, noyau générique et personnalité Linux séparable (`linux_abi=off`).

### 3.2 Ferrite : recette de bureau Arch/Wayland

Ferrite combine un noyau `#![no_std]` x86_64, un loader UEFI et vDSO (~60k lignes) pour x86-64-v3 (x2APIC, TSC-deadline, FSGSBASE, PCID, XSAVES, P/E). Il teste le noyau, la VM et le SMP jusqu'à 24 CPUs avec run queues par CPU, vol de travail, tickless, VMAs en arbre B, COW, buddy/slab, futex, signaux POSIX, epoll/eventfd/timerfd/signalfd/memfd, AF_UNIX, ELF glibc/musl et 2048 PTYs. Sa recette Wayland est DRM/KMS/GEM, syncobj, fbcon/simpledrm et pile NVIDIA OpenRM/nvdriver optionnelle ; `ferrite-userland` empaquette avec des PKGBUILDs `labwc` + wlroots. `compare.sh` exécute le même binaire sur Linux hôte et sur Ferrite au sein de neuf suites ; les politiques matérielles (blocklist PCI, NVMe en lecture seule jusqu'à autoriser l'écriture, allowlist administrative) sont un modèle pour le bring-up.

### 3.3 Rux : ABI comme spécification et vérification

Rux traite l'ABI Linux comme une spécification : 349 appels système, ext4, proc/sys, binder, io_uring ; ~454k lignes, 557 fichiers dans `kernel/src` (~413k, 97 % Rust), x86_64/riscv64/aarch64. LTP 1.139/1.869 et 2.706 cas de noyau. L'`unsafe` représente 4.427 lignes sur 382.803 (1,16 %) dans 21 fichiers audités, avec un verrou machine et 412 fichiers `#![forbid(unsafe_code)]` ; il ajoute 164 Kani, 1.190 tests d'hôte, 8 Loom, 4 SPIN, Miri nocturne et 38 divergences enregistrées. Son ordonnanceur à file globale a cinq classes (stop, deadline EDF+CBS, RT, fair, idle) ; pick 89–98 ns, lock 241–273 ns, contexte 1,23 µs. Boot de GNOME en 2.100 s avec 4 CPUs et zéro panique. Leçon : la conformité ABI se gère par la mesure, des verrous et un registre de divergences.

### 3.4 Zinnia : preuve sur matériel et critiques de Rust

Zinnia démontre Weston Wayland et XFCE X11 en QEMU et sur un ThinkPad E14 G7 réel, avec DRM/KMS, evdev, fbcon, pilotes ELF partagés depuis l'initrd, ACPI via uACPI et démarrage Limine. Son passage à C23 (2026-10-21) documente les coûts de Rust : Cargo/rustc pour les modules partagés et cibles propres, dépendance à nightly et `-Zbuild-std`, `alloc` sans allocations faillibles ni construction en place, stacks de noyau ≥28 KiB (jusqu'à 128 KiB en debug), release citée à 14,60 s sur Threadripper 9960X, ~7.390 fichiers et 4,0 GiB de build, et `dyn Trait` avec interior mutability dans VFS/DRM. Il avertit que moins d'`unsafe` ne garantit pas la sécurité : synchronisation, ordonnanceur, VM et DMA sont délicats. Leçon : l'essai sur matériel est précieux ; les avertissements sur les stacks et vtables valent pour tout noyau Rust.

### 3.5 Asterinas : framekernel et périphérique typé

Asterinas est la référence du framekernel : OSTD confîne l'`unsafe` (~14 % du code dans l'article ATC'25) et les services et pilotes s'écrivent en Rust sûr ; 240+ appels système Linux, quatre architectures (x86_64, aarch64, riscv64, loongarch64), plus de 250k lignes, OSDK et `ktest`. Se détachent `CortenMM`, `aster-device` avec un modèle typé (`Driver<B>`, `ClassDevice<C>`, `Attr<D>`) et un sysfs typé, et `aster-drm` avec `/dev/dri`, GEM dumb et KMS, qui active Xorg avec modesetting et llvmpipe. Wayland natif reste ouvert (issue #4070, 2026-10-24) et dma-buf/PRIME est en cours (PR #4518, 2026-12-17). Il ajoute overlayfs, propagation de montages, nouvelle API de montage, virtio-fs et self-host. Leçon : le framekernel exige des API solides ; le périphérique typé réduit les erreurs ; dma-buf/PRIME est la base de `linux-dmabuf` matériel.

### 3.6 Scarlet, justOS et SaeOS

Scarlet prend en charge une ABI multiple (native, Linux partielle, Android, xv6) sur des objets communs, avec l'hyperviseur SHV ; `wayland-bridge` traduit Wayland en userspace vers son compositeur SWS, isolant la traduction dans un processus non privilégié. justOS traduit l'ABI Linux (statique et glibc dynamique via `ld.so`), ajoute Wine et des paquets Debian sur JustFS ; son bureau propre est dessiné sur CPU et un client Wayland stock est testé avec DRM Linux. `test-wayland.sh` (`wl-test` + capture de pixels) est un modèle indépendant du compositeur ; l'A/B de 24 MiB avec SHA-256/`BOOT.CTL` et le boot pack de pilotes en volume en lecture seule sont réutilisables. SaeOS donne la recette minimale : Sway + foot sur virtio-gpu logiciel, multi-VT et build Nix ; son AGPL-3.0-only limite la réutilisation aux idées et à la conception.

### 3.7 Autres projets et apports spécifiques

StarryOS utilise des crates (`starry-process`, `starry-signal`, `starry-vm`) et exécute Xorg avec fbdev/evdev sur Alpine. DragonOS couvre le cloud (namespaces, cgroup2, seccomp, eBPF) sans DRM/Wayland ; KontsnorOS démarre Arch/Alpine avec 150+ appels système ; FluOS sert les statiques musl avec ~100 appels système. FreeTNU documente pourquoi Plasma Wayland est bloqué : DRM/KMS, render node, memfd, timerfd/signalfd, inotify, uevents, seat. Moss utilise `async fn` bloquant, `.await`, interdit de retenir des spinlocks en suspendant et offre `.interruptable()`. vibeOS atteint un noyau de 739 KiB et une image de 10,8 MiB, avec handles/droits et compositeur avec damage tracking. Nyx documente le coût du GPU Intel Gen9 et du Wi-Fi propres ; FTL déplace la compatibilité Linux en userspace. OchraOS, rukernel et qunix explorent le framekernel, l'ABI comme données avec Verus et les pilotes userspace avec IOMMU ; Lynux manque de licence et Trames opère en userspace.

## 4. Checklist accumulée pour Wayland (couches 0–3)

### 4.1 Couche 0 : ABI et plomberie

ELF64, `ld.so`, PIE/static-PIE et `auxv` ; `memfd_create` avec sealing, `/dev/shm`, `mmap` partagé inscriptible, `msync` et `mremap` ; `epoll`/`poll` avec `eventfd`, `timerfd` et `signalfd` ; `futex`, threads, signaux et TLS ; AF_UNIX avec `SCM_RIGHTS`, identifiants, sockets abstraits ; `inotify` réel, `openat2`/`statx`, `/proc`, `/sys`, `prctl`, capabilities et `seccomp`.

### 4.2 Couche 1 : DRM/KMS et buffers

`/dev/dri/card0`, `VERSION`/`GET_CAP`/`SET_CLIENT_CAP`/master ; `GETRESOURCES`, CRTC/encoder/connector, propriétés et blobs ; `ADDFB2`/`RMFB`, dumb buffers, mmap et GEM handles ; `SETCRTC`, `PAGE_FLIP`, événements, commit atomique ; master/VT (`VT_SETMODE`, `KDSKBMODE`, `VT_ACTIVATE`, `VT_EVENT`). Render node, GBM/EGL, dma-buf/PRIME et syncobj seulement pour l'accélération/`linux-dmabuf` ; llvmpipe + `wl_shm` suffit pour commencer.

### 4.3 Couche 2 : entrée, seat et services

evdev et ioctls de libinput ; sysfs/uevent/udev, `/sys/class/input`, `/sys/class/drm`, `/sys/class/tty` ; logind/seatd, permissions/ACL, `XDG_RUNTIME_DIR` ; systemd --user, D-Bus, journald, portails, PipeWire et XWayland optionnel.

### 4.4 Couche 3 : session et stratégie de tests

1. Tests d'hôte pour structs, ioctl et ABI.
2. Smoke Wayland générique (logind/seat/weston-headless/`wl_shm`).
3. Client Wayland stock avec `wl_shm`, `xdg-shell` et capture de pixels, sans couplage à un compositeur.
4. Matrice optionnelle de compositeurs (Sway, Weston, labwc, KDE, GNOME) installés par paquets.
5. Matrice matériel/modeset et soak prolongé.

## 5. Écarts ouverts et opportunités

- **Wayland natif dans un framekernel à TCB réduit.** Asterinas ne l'a pas encore ; Kavrion/X n'a qu'un smoke Wayland générique et un DRM moins mature qu'Asterinas.
- **Sessions installables avec des paquets Arch, un dépôt signé et un installateur sur un noyau propre.** Ferrite s'en approche avec des PKGBUILDs ; Kavrion/X apporte xpm, politique, xinstall et ISO en ligne.
- **Validation reproductible d'une session générique avec des clients stock**, sans couplage à un compositeur.
- **Comptabilité automatique des `ENOSYS`** et triage des logs de systemd, udev et NetworkManager.
- **Conformité ABI et systèmes de fichiers avec LTP/xfstests** dans un cadre reproductible.
- **Matériel physique courant.** Presque tous sont en QEMU ou sur une ou deux machines ; Nyx, Ferrix et Zinnia sont des exceptions. dma-buf/PRIME et GPU accéléré restent l'exigence dure.

## 6. Leçons transversales et licences

1. **Une ABI large ne donne pas de bureau.** DragonOS, KontsnorOS, FreeTNU et FluOS exécutent du logiciel Linux sans DRM ni Wayland ; ceux qui font tourner un bureau maîtrisent DRM/KMS, l'entrée, shm, AF_UNIX et seat.
2. **Un TCB réduit se démontre par des mécanismes vérifiables.** Listes d'autorisation, verrous machine, mesure de l'`unsafe` et vérification formelle séparent Rux, Asterinas et Ferrix.
3. **La comparaison différentielle avec Linux est l'oracle le plus utile.** Exécuter le même binaire ou la même opération sur l'hôte et l'invité détecte des erreurs de sémantique invisibles aux tests unitaires.
4. **Chaque affirmation a besoin d'un test qui puisse échouer** et d'un contrôle négatif qui confirme qu'il échoue quand on casse la vérification.
5. **Les licences conditionnent la réutilisation.** MIT, BSD et Apache-2.0 permettent de réutiliser avec attribution et avis (Apache inclut une concession de brevets) ; MPL-2.0 est copyleft par fichier ; GPL-2.0-only est incompatible avec GPL-3.0-only ; AGPL-3.0-only est copyleft fort même en réseau ; sans licence, on ne réutilise pas. Ce n'est pas un conseil juridique.
6. **Les projets crédibles publient leurs limites.** Les matures déclarent « pas terminé » ; les README à gros titres sans tests, releases ni logs ne sont pas des preuves.

## 7. Sources et vérification

Sources publiques consultées le 2026-12-18 (revérifier licences et état) :

- **Ferrix:** https://github.com/ferrix-os/ferrix · https://ferrix-os.org
- **Ferrite:** https://github.com/lxe/ferrite · https://github.com/lxe/ferrite-userland
- **Rux:** https://github.com/topkernel/Rux · https://topkernel.github.io/Rux/en/
- **Zinnia:** https://github.com/zinnia-os/zinnia · https://zinnia-os.org · https://github.com/zinnia-os/bootstrap
- **Asterinas:** https://github.com/asterinas/asterinas · https://asterinas.github.io/book/
- **Scarlet:** https://github.com/petitstrawberry/Scarlet · http://scarlet-os.org
- **justOS:** https://github.com/justapps-it/justOS · https://justos.dev
- **StarryOS:** https://github.com/Starry-OS/StarryOS · https://github.com/arceos-org/starry-next
- **SaeOS:** https://github.com/sae-os/saeos · https://saeos.dev
- **DragonOS:** https://github.com/DragonOS-Community/DragonOS · https://dragonos.org
- **KontsnorOS:** https://github.com/Kontsnor/KontsnorOS · https://www.kontsnor.com
- **OchraOS:** https://github.com/Kocurowy96/OchraOS
- **FreeTNU:** https://github.com/tnuproject/freetnu
- **Moss:** https://github.com/hexagonal-sun/moss-kernel
- **Kerla / FTL:** https://github.com/nuta/kerla · https://github.com/nuta/ftl
- **Redox:** https://github.com/redox-os/redox · https://www.redox-os.org
- **vibeOS:** https://github.com/DimitriFourny/vibeOS
- **Nyx:** https://github.com/Asmodeus14/Nyx
- **Lynux:** https://github.com/Lyncredible/lynux
- **rukernel:** https://github.com/tamnd/rukernel
- **FluOS:** https://github.com/RodolfoBonis/FluOS
- **IRON OS:** https://github.com/macorredor270/iron-os
- **Rabbit:** https://github.com/NicolasBecasAzagra/Rabbit
- **qunix:** https://github.com/quinnjr/qunix
- **Trames runtime:** https://github.com/project-trames/trames-runtime

Documentation citée : `docs/desktop-kde-wayland.md` (FreeTNU), `docs/graphics/wayland-bridge.md` (Scarlet), `scripts/test-wayland.sh` et `scripts/linux/wl-test.c` (justOS), `docs/sway.md` (SaeOS), `docs/x11.md` (StarryOS) ; ATC'25, issues #2938, #3126, #4070 et PR #4518 (Asterinas) ; blog « Rewriting » de Zinnia (2026-10-21). Kavrion/X utilise une documentation interne sans URL publique. CottonOS (https://github.com/aryansrao/CottonOS) est exclu pour faible recoupement et licence incertaine.

## Conclusions

Les preuves montrent trois résultats. Premièrement, plusieurs noyaux Rust implémentent une ABI Linux utilisable avec des TCB différents : monolithe avec vérification différentielle (Ferrite), spécification avec LTP (Rux), personnalité Linux sur objets (Ferrix) et framekernel (Asterinas). Deuxièmement, Wayland ou X11 avec de vrais clients est viable avec DRM/KMS, entrée, shm, AF_UNIX et seat, avec des démonstrations sur matériel (Zinnia), NVIDIA (Ferrite), compositeur propre (Ferrix) et recettes minimales (SaeOS). Troisièmement, aucun projet ne réunit TCB réduit, Wayland accéléré, paquets standard et validation reproductible large.

Manquent dma-buf/PRIME et GPU réel, la validation de sessions avec clients stock, la conformité ABI/filesystems dans des cadres locaux, le triage d'`ENOSYS` et le matériel physique. Les travaux futurs doivent les mesurer avec des tests qui puissent échouer, une comparaison avec Linux, des limites publiées et des licences compatibles.

---

*Série « La frontière du noyau » : [index](../introduccion-y-metodo/) · précédent : [Tailles, performance et validation — La frontière du noyau — X](../tamanos-rendimiento-y-validacion/) · suivant : [Patrons, risques et agenda ouvert — La frontière du noyau — XII](../patrones-riesgos-y-agenda/).*
