---
title: "Tailles, performance et validation — La frontière du noyau — X"
description: "Étude de mesures de taille, de démarrage et de performance, budgets mémoire, pyramide de tests, ABI différentielle, fuzzing, vérification formelle et reproductibilité."
keywords: ["performance", "benchmark", "démarrage", "QEMU", "OVMF", "KVM", "ABI différentielle", "fuzzing", "vérification formelle", "reproductibilité", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 10
categories: ["Technologie", "Recherche", "Systèmes d'exploitation", "Performance et tests"]
image: "/images/blog/nucleo-frontera-10.webp"
---

# Tailles, performance et validation — La frontière du noyau — X

## Résumé

Cette partie examine comment on mesure et valide un noyau : conditions, tailles, binaires, images, mémoire, performance de démarrage, pyramide de tests, ABI différentielle, fuzzing, vérification formelle et reproductibilité. Elle utilise Kavrion/X (2026-12-17/20) comme exemple circonscrit et compare Rux, Ferrite, Ferrix et Asterinas.

## 1. Méthode de mesure et niveaux de preuve

Les chiffres sont ceux d'un instantané : code et binaires du 2026-12-20 ; performance et tests issus de mesures documentées (2026-12-17/19), avec profil, machine, charge et version. La preuve va de E1 (mesure locale avec log) et E2 (test vert) à E3 (documenté), E4 (capacité auto-déclarée) et E5 (rumeur) ; un E1 ne se généralise pas.

Fixer le scénario est obligatoire : profil release ou debug (~3× plus lent et épuise les timeouts), KVM ou TCG, CPUs/RAM, version et timeout. Toute validation enregistre commande, profil, accélération, CPUs/RAM, log, marqueurs, échecs, avertissements, date et version ; sans cela, un « vert » n'est pas une preuve.

La méthode sépare les phases (firmware, stub, noyau, initramfs, systemd et premier usage), répète pour donner plage et médiane, confronte l'horloge murale et `Startup finished in ...`, enregistre les logs et compare avec le même rootfs et le même matériel.

Pour comparer les sources, on distingue les niveaux A (code, documentation et mesures propres), B (dépôts et documentation publique d'autres noyaux) et C (résumés et notes). Les chiffres externes sont confrontés aux tests, releases et logs ; publier la commande et l'environnement, et appliquer le même critère des deux côtés, sont des exigences de comparabilité.

## 2. Tailles de code et limites

Les lignes ne mesurent pas la qualité ; elles dimensionnent l'effort et le poids relatif. Comme les critères varient (tests inline, générés, userland, commentaires), comparer exige le même critère ou `cloc`/`tokei`. La mesure (2026-12-20) compte les `.rs` avec tests inline, blancs et commentaires et exclut `target/`, `vendor/`, `.local/`, outils et scripts.

| Composant | Fichiers `.rs` | Lignes `.rs` |
|---|---:|---:|
| `repos/kernel` | 282 | 121.698 |
| `repos/kernel-fs` | 100 | 39.046 |
| `repos/kernel-drivers` | 91 | 40.574 |
| `repos/kernel-core` | 58 | 18.810 |
| `repos/kernel-net` | 56 | 18.240 |
| `repos/kernel-gfx` | 28 | 8.647 |
| `repos/kernel-libs` | 31 | 10.174 |
| `repos/kernel-abi` | 15 | 2.698 |
| `repos/kernel-tests` | 23 | 10.045 |
| `repos/kernel-user` | 6 | 1.356 |
| `repos/kernel-tools` | 2 | 1.133 |
| `repos/kernel-boot` | 2 | 257 |
| `libs/ext4-ro` | 37 | 11.203 |
| `libs/free-list-alloc` | 2 | 910 |
| **Total** | **733** | **284.791** |

Le gros est dans les services (`kernel`, `kernel-fs`, `kernel-drivers`, `kernel-net`) ; le TCB (`kernel-core`/architecture et `kernel-abi`/`boot`) est une petite fraction, cohérent avec le framekernel. Limites : 600 lignes souple et 800 dure ; `unsafe` interdit hors du TCB (dette documentée pour loader, copies et init), objectif < 5 % ; 14 membres, 13 dépôts ; Rust 1.100.0 ; cibles `x86_64-unknown-none`/`x86_64-unknown-uefi` ; dépendance `uefi = "=0.42.0"`.

Hors cas, Rux totalise 454k lignes (453.501 dans `kernel/`, 97 % Rust), `unsafe` de 4.427 lignes (1,16 %, 21 fichiers audités), 349 appels système et ~2.706 cas ; Asterinas dépasse 250k (~200k Rust) avec un TCB ~14 % dans OSTD, 240+ appels système et 4 architectures ; Ferrite approche 60k lignes Rust entre noyau, loader UEFI et vDSO ; Zinnia cite 14,60 s de build et ~7.390 fichiers/4,0 GiB. Kavrion reste dans la plage petite ou moyenne ; les lignes ne mesurent pas la qualité.

Les lignes ne reflètent pas non plus la génération, la couverture ni la difficulté : Rux et Asterinas accompagnent le chiffre d'un budget d'`unsafe`, d'appels système et de tests. Elles servent à l'effort, pas à la correction.

## 3. Binaires, images et budget mémoire

Les binaires dépendent de release/debug, des features et de la configuration ; les images, du profil et de ce qui est embarqué. Les chiffres (2026-12-20) sont des `stat` de release.

| Artefact | Taille |
|---|---:|
| `kernel-uefi.efi` release | 3.653.120 B (~3,48 MiB) |
| `initramfs.cpio` officiel | 13.312 B (~13 KiB) |
| `vmlinuz-linux` + `initramfs-linux.img` live | 17.478.144 B (~16,7 MiB) + 247.748.458 B (~236 MiB) |
| ISO en ligne | ~1,2 GiB |

Les chiffres live sont ceux de Linux/archiso et l'initramfs officiel n'inclut pas le rootfs. Les chiffres antérieurs (`BOOTX64.EFI` ~4,6 MiB, initramfs ~20,1 MiB) sont des configurations différentes, non des contradictions si l'on cite date et profil.

| Ressource ou limite | Valeur |
|---|---|
| Région haute de userspace | 1 GiB |
| Page cache global | 4096 pages = 16 MiB, bypass ≥128 KiB |
| `dir_cache` / read-ahead ext4 | 16.384 entrées LRU / 8 blocs |
| Heap UEFI | 512 MiB |
| Processus / fds / chemin | 2048 / 4096 / 4 KiB |
| RAM de VM / objectif idle | 4–16 GiB / < 128 MiB |

Le budget d'image et de mémoire se fixe par couches : noyau, initramfs, rootfs et état en cours d'exécution. Les images live se comparent avec prudence car l'initramfs d'archiso inclut firmware et modules et le rootfs compressé domine le total ; des projets comme vibeOS (10,8 MiB) ou justOS (A/B de 24 MiB) optimisent le déploiement complet. Les valeurs de mémoire sont des plafonds de conception et doivent être confrontées au RSS réel ; les stacks de 16 KiB avec page de garde de Rux sont une référence externe.

## 4. Performance de démarrage, opérations et régressions

| Date et scénario | Démarrage | Décomposition |
|---|---|---|
| 2026-12-17, image installée KVM | ~28 s mural jusqu'au login | `Startup finished in 250 ms (kernel) + 24,897 s (userspace) = 25,148 s`; local-fs 11,793 s; sysinit 22,375 s |
| 2026-12-19, profil full installé KVM | `Startup finished` 3,65–4,37 s (médiane 3,82 s); login 5,62–6,71 s (médiane 5,81 s) | kernel 124–156 ms + userspace 3,52–4,22 s |
| Linux sur le même rootfs | total 6,3–8,2 s; login 9,5–13,7 s | userspace ~2,8 s; kernel+initrd 3,4–5,3 s |

Le goulot des 28 s était dans userspace et le FS, pas dans le noyau ; les gains sont venus des caches, de systemd et des services. Kavrion gagne en kernel+init et total/mural ; Linux en userspace pur. Les chiffres de 28 s et 3,8 s sont des configurations différentes.

Optimisations : `dir_cache` ext4 (LRU 16.384) et inode cache à références faibles ont fait baisser `stat /usr/bin/ls` de 1,004 ms à 0,068 ms et `scandir+stat /usr/bin` de 1.365,6 ms à 186,7 ms ; s'y sont ajoutés page cache avec bypass, read-ahead, ext4 in-place avec getdents/readdir mis en cache et `timeout 0`.

Objectifs : appel système trivial ~0,66 µs (< 1 µs en QEMU) ; démarrage jusqu'au rootfs < 5 s (~3,8 s en KVM) ; `cyclictest` p99 < 1 ms. Une régression > 10 % par release oblige à enquêter ; des garde-fous automatiques manquent pour toutes les métriques.

La performance se juge par budgets par sous-système (alloc/reclaim, ordonnanceur, FS, IRQ, IPC) et garde-fous en CI, non par un unique démarrage. Rux publie des latences d'ordonnanceur (pick 89–98 ns, lock 241–273 ns, changement de contexte 1,23 µs) et des verrous ; Ferrite teste jusqu'à 24 CPUs avec run queues et tickless. Un soak de plusieurs heures avec 4 CPUs et zéro panique mesure la stabilité, pas la vitesse ; les deux axes comptent, et optimiser sans profil améliore souvent la mauvaise partie.

## 5. Pyramide de tests, suites, builds et smokes

Une exigence sans test n'est pas implémentée ; la qualité se mesure par des jalons exécutables, des régressions couvertes et des preuves reproductibles.

| Niveau | Ce qui est testé | Où | Preuve |
|---|---|---|---|
| 1 | Logique pure : FS, parseurs, allocateurs, ABI, réseau | Hôte | `cargo test`, property tests |
| 2 | Appels système et ABI face à Linux | Hôte et invité | fixtures, différentiel, LTP/strace |
| 3 | Démarrage, initramfs, shell, systemd, login | QEMU/OVMF | smokes et logs série |
| 4 | Paquets, réseau, Mesa/Wayland, KBI | QEMU/OVMF | xpm, NetworkManager, smokes |
| 5 | Installation et système installé | QEMU/OVMF | xinstall, cidata, E2E |
| 6 | Stress, chaos, formel, matériel, performance | Hôte, QEMU, lab | SMP, power-cut, soak, Loom/Kani/Miri |

La pyramide répond au coût : les tests d'hôte attrapent parseurs, allocateurs et layouts ; les smokes QEMU/OVMF couvrent démarrage et intégration ; matériel et soak sont réservés à ce qui n'est pas simulable. Ferrix sépare la logique pure dans `src/lib` pour fuzz, Miri et Loom ; Ferrite intègre lockdep SMP et différentiels. Sans contrôle négatif ni log, un test n'atteste pas ce qu'il couvre.

Vérifications hôte : `cargo fmt --check`, `cargo test --workspace --offline -- --test-threads=1`, `cargo clippy --workspace --all-targets --offline -- -D warnings`, clippy UEFI (`--features uefi --bin kernel-uefi` target `x86_64-unknown-uefi`) et `cargo check --target x86_64-unknown-none` ; sans `--all-features`.

| Suite (2026-12-19) | Résultat |
|---|---|
| Workspace | 2797 exécutés, 0 échecs, 1 ignoré |
| `kernel-packaging/tests/run.sh` | vert (≥204 checks auparavant) |
| `mkxiso` / `xpm` / `xpkg` / `xpm-aur` | 729 rootless / 585 / 335 / 83 |
| `sb-sign-test` | omissible sans outils ; à ne pas compter comme vert |

Relevés antérieurs (2026-12-17) : kernel 940, kernel-fs 340, kernel-abi 45, ext4-ro 31 ; le total est monté à 2592 puis 2797.

Builds : noyau `x86_64-unknown-none --release`, stub UEFI `--features uefi`, image/ESP `xtask image`, exécution/capture `xtask run`/`screenshot`, sources `xtask dist`. Le release est obligatoire pour F6 (debug ~3× plus lent) ; les changements de fixtures exigent de reconstruire l'initramfs.

Smokes QEMU/OVMF : `boot-smoke`, `matrix-smoke`, KMA, filemap, PTY, Mesa, Wayland, sandbox, high, TPM et Secure Boot. La matrice croise KVM/TCG ; CPUs 1/4/8 ; RAM 512 MiB/4/16 GiB ; OVMF UEFI, TPM ou Secure Boot ; disque virtio-blk/NVMe/AHCI ; entrée virtio-input/xHCI/PS/2 ; réseau virtio-net/e1000e/r8169 ; GPU virtio-gpu 2D/headless/GOP ; build release/debug ; démarrage kernel+initramfs, KBI+systemd-boot ou ISO UEFI/BIOS.

## 6. ABI différentielle, chaos, vérification formelle et reproductibilité

L'ABI différentielle exécute le même binaire ou la même opération sur Linux hôte et invité et compare sortie, `errno`, structs et effets ; c'est le patron de Ferrite (`compare.sh`), Lynux et OchraOS. Chaque divergence est enregistrée (Rux : 38 entrées) ; les suites de type LTP (`syscalls/`, `fs/`, `mm/`, `sched/`) servent de *forcing function* (Rux : 1.139/1.869 LTP et 2.706 cas). Complètent `strace`, fixtures et tests `#[repr(C)]`.

Bugs qui enseignent : les complétions de poll/epoll dans le slot du thread au lieu du leader causaient des échecs de GLib/NetworkManager et de faux `POLLNVAL` ; `/proc/status` sans masques de signaux cassait systemd ; le shrink de `brk` corrompait le tas de PID 1 ; l'`execve` de Static-PIE exigeait ET_DYN sans `PT_INTERP` et auxv ; `mremap` était nécessaire pour Mesa/LLVM.

Stress, chaos et formel : `cargo-fuzz` couvre les parseurs ELF, cpio, ext4, réseau, ACPI et ioctls, avec corpus et régressions ; syzkaller attend une surface L2/L3 stable. L'injection de fautes touche l'allocation, les IRQ, le DMA et le FS, avec QEMU tué pendant des écritures et vérification par `e2fsck`/montage ; le stress SMP couvre locks, migration, IPIs et TLB shootdown. Ferrix vérifie btrfs avec `btrfs check` après des centaines de coupures de QEMU. Loom et SPIN modélisent mutex PI, timers, locks et ordonnanceur (Rux : 8 Loom et 4 SPIN) ; Kani, CBMC et Miri attaquent `unsafe`, refcounts, page tables et parseurs (Rux : 164 Kani ; Ferrite : Loom/Kani/CBMC) ; le soak exige des heures avec 4 CPUs et zéro panique (Rux : 2.100 s pour GNOME).

La priorité formelle suit le coût de la panne : futex, mutex PI, page tables, timers et allocateurs avant le noyau complet. Kani et CBMC prouvent `unsafe` et refcounts ; Loom et SPIN explorent des interleavings petits ; Miri détecte l'`undefined behavior` ; le fuzzing couvre l'entrée non fiable. Les modèles doivent rester proches du code.

Reproductibilité : build hors ligne avec `vendor/` et `rust-toolchain.toml` ; `SOURCE_DATE_EPOCH` ; timestamps reproductibles dans mksquashfs, serial/volume ID invariants en FAT, tar/cpio déterministe, PE/GRUB SBAT déterministe et double build comparé ; SBOM (`pkglist`, `sbom.spdx.json`), SHA-256/512, signatures GPG/CMS/PE, Secure Boot et TPM. Clés de release hors du dépôt ; celles de laboratoire ne sont pas de production.

## 7. DoD, rapport et culture de la preuve comparée

Une définition opérationnelle de « terminé » exige un format propre ; des tests du workspace ou du crate concerné au vert ; clippy sans avertissements et clippy/check UEFI et `x86_64-unknown-none` ; les smokes concernés et F6 release ; une documentation à jour ; une checklist de sécurité sans violations de taille, d'`unsafe` ou de dépendances ; et une preuve liée (logs, commandes, résultats). Rapporter inclut fichiers modifiés, API, tests, résultat de `check`/`test`, lint, smokes avec commande, profil, accélération, timeout et log, limitations, travail différé et documentation.

La culture comparée distingue les matures : Rux publie un budget d'`unsafe` avec verrou, 1.190 tests d'hôte (118 suites de propriétés), 164 Kani, 8 Loom, 4 SPIN, Miri nocturne, LTP, 38 divergences et soak de GNOME ; Ferrite a 9 suites (ABI, réseau, ext4/JBD2, USB, lockdep SMP, parseurs, Loom/Kani), `compare.sh`, `selfhost.sh`, fuzzers, soak et netconsole ; Ferrix vérifie les étapes avec contrôles négatifs, fuzz/Miri et `btrfs check` après des centaines de coupures ; Asterinas utilise OSDK, `ktest` et xfstests ; Moss, 230+ tests et `usertest`. Le contrôle négatif est méthode : casser la vérification et voir le test échouer.

Publier ses limites fait partie de la preuve : les projets crédibles déclarent ce qui n'est pas terminé. Sans limites ni logs, les chiffres spectaculaires perdent la confiance ; la reproductibilité pèse plus que l'ampleur. Dans Kavrion, ses chiffres valent pour les instantanés indiqués.

## 8. Étude de cas : Kavrion et X

État de validation au 2026-12-20 :

| Domaine | Dernière preuve |
|---|---|
| Hôte workspace | 2797 tests, 1 ignoré ; fmt/clippy propres (2026-12-19) |
| Outils | xpm 585, xpkg 335, xpm-aur 83 ; mkxiso 729 ; packaging vert |
| Démarrage ISO | UEFI GRUB vérifié ; le noyau live affiche la version Linux |
| Auto-installation en ligne | 41 paquets core et 42 avec `cowsay`, `KAVRION_INSTALL_DONE`, identité X |
| Full + Hyprland | 111 paquets, 117 checks ; non répété sur l'ISO 2026-12-20 |
| Installateur / matériel | interactif en attente en VM ; matériel et GPU hors du MVP |

E2E : l'offline historique a installé core avec ~210 paquets (36 obligatoires) en ~46–58 s et a démarré en ~28 s ; l'ISO en ligne du 2026-12-20 a terminé core avec 41 et core+`cowsay` avec 42 jusqu'à `KAVRION_INSTALL_DONE` avec l'identité X ; `full`+Hyprland antérieur (111 paquets, 117 checks, AUR) n'a pas été répété. Le système installé se teste en démarrant le disque avec UEFI/OVMF (systemd-boot → KBI → Kavrion → initramfs → ext4 → systemd → login) et en vérifiant l'identité, `systemctl --failed`, `journalctl -b`, le réseau et le shell, y compris la régression des masques de signaux dans `/proc/<pid>/status` (`SigPnd/ShdPnd/SigBlk/SigIgn/SigCgt`).

Limites ouvertes : installateur interactif, marque visible sans « Linux », matériel physique, GPU accéléré, reproductibilité bit à bit, signature de release, TPM physique et répétition de `full` sur l'ISO en vigueur.

## Conclusions

Mesurer et valider font partie de la conception du noyau : ils exigent un scénario fixé, des phases séparées, de la répétition, des logs et une comparaison juste. Le binaire est modéré, le goulot de démarrage était dans le FS et le userspace, et les caches ont dominé l'amélioration ; les objectifs de performance doivent devenir des garde-fous automatiques. La validation mature combine tests d'hôte, ABI différentielle, smokes QEMU/OVMF, E2E, chaos, fuzzing, modèles formels, reproductibilité et matériel réel. Kavrion couvre l'hôte, les smokes et l'E2E en ligne ; il lui manque une suite différentielle large, LTP/xfstests, un soak long, du matériel physique, la signature et la reproductibilité complète.

---

*Série « La frontière du noyau » : [index](../introduccion-y-metodo/) · précédent : [Démarrage, empaquetage et cycle de vie — La frontière du noyau — IX](../arranque-empaquetado-e-instalacion/) · suivant : [État de l'art : noyaux Rust — La frontière du noyau — XI](../estado-del-arte-kernels-rust/).*
