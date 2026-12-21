---
title: "Démarrage, empaquetage et cycle de vie — La frontière du noyau — IX"
description: "Revue de la chaîne de démarrage UEFI, des formats d'image, de l'initramfs, de l'empaquetage du noyau, des installateurs, des médias live, du cycle de vie et de la chaîne d'approvisionnement."
keywords: ["UEFI", "systemd-boot", "UKI", "initramfs", "Secure Boot", "TPM", "reproductibilité", "empaquetage de noyau", "installateur", "ISO live", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 9
categories: ["Technologie", "Recherche", "Systèmes d'exploitation", "Démarrage"]
image: "/images/blog/nucleo-frontera-9.webp"
---

# Démarrage, empaquetage et cycle de vie — La frontière du noyau — IX

## Résumé

Cette partie passe en revue la chaîne de démarrage UEFI, les formats d'image, A/B et rollback, l'initramfs, l'empaquetage et la politique du noyau, les installateurs, les médias live et la chaîne d'approvisionnement. Elle compare Ferrix, Ferrite, Rux, Zinnia, Asterinas, justOS et Scarlet (instantané 2026-12-18) et utilise Kavrion/X (instantané 2026-12-20) comme cas circonscrit.

## 1. Chaîne de démarrage : étapes et responsabilités

En x86_64 UEFI, chaque étape du démarrage valide ce qu'elle reçoit : firmware et chargeur n'appartiennent pas à la base de confiance du noyau.

| Étape | Responsabilité | Contrat |
|---|---|---|
| Firmware UEFI | POST, mémoire, PCIe, choix de l'entrée | Carte mémoire, GOP, RSDP |
| Chargeur ou stub | Charger le noyau, la cmdline et l'initrd | PE UEFI, Limine, GRUB, systemd-boot, PVH ou protocole Linux |
| Noyau | Architecture, mémoire, ordonnanceur, VFS et pilotes | `BootInfo` versionné avec *magic* et version, cmdline, initrd |
| Initramfs | Résoudre `root=`, monter la racine et les pseudo-filesystems, exécuter init | `root=`, UUID ou label, `argv` |
| Init et userspace | PID 1, targets, getty, login, services | systemd ou un autre init |

Le contrat chargeur-noyau doit être explicite et versionné : `BootInfo` avec *magic*, version, plages de mémoire, initrd et cmdline ; le noyau valide plages, alignement et checksums et n'exécute pas de données du chargeur. Linux utilise un stub EFI, GRUB ou systemd-boot. Bonnes pratiques : initramfs réduit, noyau et entrée précédents comme secours, vérifier l'image avant de changer le `default`, et Secure Boot, signatures et TPM dans le cadre d'une politique de récupération. Tester dans OVMF avec Secure Boot n'équivaut pas à une chaîne de confiance de production.

## 2. Formats d'image de démarrage, A/B et rollback

L'UKI (*Unified Kernel Image*) est un PE avec noyau, initramfs, cmdline et métadonnées dans des sections ; `systemd-stub` les expose et systemd-boot peut la démarrer. Elle apporte mise à jour atomique, signature PE et mesure TPM, mais dépend du protocole Linux et de l'outillage de `systemd-stub`. Une image propre avec initramfs embarqué découple le format et sert quand le noyau n'implémente pas le stub EFI de Linux ; en échange, elle exige spécification, outils, signature et vérification propres.

La mise à jour A/B conserve deux slots ou une paire actuel-précédent avec version et checksum. Avant de changer le `default`, la candidate est vérifiée ; l'entrée précédente doit continuer à démarrer et le rollback est testé. Les cas limites sont la coupure de courant, l'ESP pleine, la version corrompue et le downgrade. L'ESP FAT32 sans journaling exige un ordre d'écriture, des copies et une vérification. justOS utilise A/B de 24 MiB avec SHA-256 et `BOOT.CTL` ; Ferrix, A/B avec secours, vérification et étapes 0–12 vérifiées sur x86_64, AArch64 et ARMv7-A ; OchraOS, A/B avec EROFS. Le coût est l'espace, la collecte des slots et la coordination avec le chargeur et le TPM.

## 3. Initramfs minimal et rootfs réel

L'initramfs est une archive temporaire que le noyau décompresse en mémoire pour exécuter un userspace précoce : il localise la racine réelle, prépare son accès et exécute `init`, sans remplacer le système installé. Il inclut le pilote de stockage et les modules nécessaires, résout `root=` par périphérique, UUID ou label, monte les couches de bloc et les pseudo-filesystems avec les bonnes permissions (`/run` 0755, `/dev/shm` 1777), copie la résolution DNS, construit un `argv` terminé par NUL et diagnostique l'absence de racine.

La séparation initramfs/rootfs réduit la surface et le temps : sous Linux, ils sont générés par mkinitcpio, dracut ou booster et régénérés avec le noyau ; en live, il inclut firmware et modules et grossit beaucoup ; les comparaisons de taille doivent distinguer les deux cas. Noyau et initramfs sont signés, versionnés et mis à jour comme une unité ; résoudre `ConditionNeedsUpdate` avec `touch /usr` et `systemd-update-done` évite du travail au premier démarrage.

## 4. Empaquetage du noyau, politique et distribution des sources

Le noyau est un paquet critique : il fournit `linux` dans les systèmes de type Arch, entre en conflit avec d'autres noyaux, inclut image, initramfs, en-têtes, scripts et politique. Séparer données et politique du binaire permet de changer les règles sans recompiler. Une politique déclarative avec hooks de synchronisation, rechargement et index de modules applique des gardes cohérentes et, en mode *fail-closed*, rejette les transactions sur le noyau, le démarrage ou les modules s'il manque ou s'il est invalide. Une ABI de modules propre, versionnée, signée et séparée de Linux évite d'émuler KABI et de charger des `.ko`, en échange de déclarer la version du noyau.

Ferrite utilise des PKGBUILDs d'Arch et un bureau Wayland avec labwc/wlroots ; Ferrix combine un userland propre et des binaires Debian ; Rux part d'Ubuntu 22.04/24.04 ; Zinnia utilise un bootstrap de type Void/xbps avec des pilotes ELF depuis initrd ; justOS installe Debian sur JustFS ; Asterinas utilise AsterNixOS et Nix ; Scarlet compose des bundles multi-ABI. Un tarball avec `vendor/`, scripts et SHA-256 documente l'arbre, mais ce n'est pas une release signée : celle-ci exige signature des artefacts, source reproductible et SBOM.

## 5. Installateurs : flux, profils et validation

L'installateur est un orchestrateur à états vérifiables : il vérifie UEFI, outils, actifs, réseau et espace ; configure disque, mode *wipe* ou dualboot, ESP, langue, clavier, fuseau horaire, hostname, identifiants et profil ; partitionne en GPT avec ESP FAT32 et racine ext4 ou prépare un espace libre ; formate, monte, installe les paquets en ligne ou depuis des dépôts locaux, copie noyau, initramfs et outils, configure identité, utilisateurs, groupes et shell, provisionne services et entrées, valide et démonte.

La validation ultérieure vérifie montages et UUID, paquets requis, absence de noyaux non autorisés, exécutables clés, conception du noyau et entrées, identité, locale, fstab, utilisateur, groupes, services et réseau ; si quelque chose échoue, elle abandonne sans émettre le marqueur de succès. L'auto-installation utilise un paramètre de cmdline (`kavrion.auto=1` ou `xauto=1`) et un disque `cidata` avec `x-install.json`, et échoue bruyamment s'il manque quelque chose ou si le réseau ne répond pas. Les E2E automatiques ne remplacent pas le test du flux interactif complet dans une VM réelle.

## 6. Médias live, empaquetage natif et cycle de vie

Un média live empaquette chargeur UEFI/BIOS, noyau live, initramfs avec firmware et modules, rootfs compressé —squashfs ou erofs— et outils. La variante en ligne télécharge depuis les miroirs officiels ; l'offline embarque des dépôts ou des paquets. Le générateur doit couvrir des profils compatibles avec archiso, les modes iso/netboot/bootstrap, Secure Boot, dm-verity, SBOM et reproductibilité. L'initramfs et le rootfs dominent la taille. Un noyau emprunté à une autre plateforme simplifie le bring-up, mais introduit une dépendance d'ABI et des marques tierces dans le live ; le système installé doit démarrer avec son propre noyau.

Le cycle de vie installé inclut mises à jour, hook de noyau, vérification d'image, changement d'entrée, sauvegarde, rollback et premier démarrage avec réseau et systemd résolus. La séparation des versions de modules et la validation de l'ABI et de `vermagic` évitent les chargements incompatibles. La durabilité et les coupures de courant sont déclarées et testées ; ext4 sans journal n'offre aucune garantie de journaling.

## 7. Chaîne d'approvisionnement et reproductibilité

La chaîne couvre compilation et artefact : toolchain figée, dépendances vendorisées, signature des dépôts et des paquets, clés de release hors du dépôt, SBOM et checksums. Un dépôt local signé avec une clé de laboratoire est une avancée de laboratoire, pas de production. Un Secure Boot propre et un TPM physique complètent la chaîne seulement avec une politique de récupération et une mesure vérifiable.

La reproductibilité bit à bit exige `SOURCE_DATE_EPOCH`, des timestamps reproductibles dans mksquashfs, un serial et un volume ID invariants en FAT, un ordre déterministe dans tar et cpio, des PE et GRUB SBAT déterministes et la comparaison de deux builds. SBOM (`pkglist`, `sbom.spdx.json`), sommes SHA-256/512 et signatures GPG/CMS/PE documentent le résultat. La signature de release, la reproductibilité complète et l'audit des clés restent en suspens dans Kavrion.

## 8. Comparatif de démarrage, empaquetage et cycle de vie

| Projet | Démarrage | Empaquetage et userland | Leçon |
|---|---|---|---|
| Ferrix | Étapes 0–12 ; A/B avec secours | Userland propre et Debian ; racine btrfs | Rollback et tests par affirmation |
| Ferrite | Chargeur UEFI propre et vDSO | PKGBUILDs Arch ; labwc/wlroots | Empaquetage standard sans coupler le noyau |
| Rux | Noyau multiarchitecture | Ubuntu 22.04/24.04 ; systemd 255 | Userland standard et LTP |
| Zinnia | Limine ; pilotes ELF depuis initrd | Bootstrap type Void/xbps | Coût des modules partagés |
| justOS | A/B 24 MiB, SHA-256 et `BOOT.CTL` | Debian sur JustFS ; boot pack RO | Slots A/B et pilotes séparés |
| Asterinas | OSDK, PVH/Firecracker | AsterNixOS ; self-host Nix/Cargo | OSDK et ktest reproductibles |
| Scarlet | Bundles ; hyperviseur SHV | Base, bureau, Debian, Android | Personnalités isolées |

Ferrite, Rux, justOS et Zinnia réutilisent des formats connus et concentrent l'effort sur l'ABI et la politique ; Ferrix, Scarlet et Asterinas développent davantage de pièces propres en échange de maintenance. Mise à jour et rollback doivent être testés.

## 9. Étude de cas : Kavrion et X

UEFI charge `BOOTX64.EFI` (application EFI PE32+). Le stub obtient GOP, carte mémoire et RSDP, capture `LoadOptions` UTF-16LE/ASCII comme cmdline, appelle `ExitBootServices` et saute au noyau avec un `BootInfo` validé. Le noyau initialise architecture, mémoire, ordonnanceur, VFS et pilotes de base. L'initramfs officiel, freestanding et sans libc, résout `root=`, `root=UUID=` ou `root=LABEL=` ou scanne ext4, monte la racine RW et les pseudo-filesystems, copie `resolv.conf`, construit `argv` avec NUL et exécute `systemd` ; systemd 262 comme PID 1 atteint `multi-user.target`, tty1 et ttyS0.

La KBI (*Kavrion Boot Image*) est une image EFI avec une section `.kavrion` qui embarque `initramfs.cpio` ; elle remplace l'UKI de `systemd-stub` parce que Kavrion est une application EFI et non un noyau Linux. Elle vit dans l'ESP (`/boot/EFI/Linux/...efi`) et systemd-boot la démarre avec `root=UUID=...`. `x kernel sync` construit et vérifie la KBI avant de remplacer le `default`, met à jour l'entrée et `loader.conf` (`timeout 0`, `default kavrion.conf`), conserve la précédente comme secours et admet `--stage` ; `x kernel list/info/update/rollback` gèrent les versions. L'ESP est en FAT32, bien que l'installé ne monte pas `/boot` dans fstab ; l'installateur et le live la manipulent, eux. Risques : coupure de courant, ESP pleine, version corrompue et downgrade.

`kavrion-kernel` fournit `linux`, entre en conflit avec `linux`, `linux-lts` et `linux-zen`, et inclut noyau UEFI/KBI, initramfs, scripts, outils et politique. Il est construit avec `xpkg`/`makepkg` et `tools/build-packages.sh` ; le dépôt local `kavrion.db` est signé avec GPG (`sig_level=required`, clé de laboratoire) et réunit historiquement 11 `.xp` (6 base et 5 bureau). `kavrion-kernel-policy` est un TOML que xpm valide : le profil `kavrion` évite les dépôts Arch, exige `kernel_provider = kavrion-kernel`, des modules signés et un avertissement DKMS, refuse `linux-headers` et laisse firmware/api-headers comme optionnels ; `arch-compat` active les dépôts Arch, maintient le fournisseur et bloque les noyaux Linux. Les règles bloquent les noyaux Arch sauf `--force`, protègent `kavrion-kernel*` et exigent un fournisseur ; les hooks synchronisent le noyau, rechargent la politique et mettent à jour l'index des modules. C'est *fail-closed* : sans politique valide, xpm rejette les transactions sur le noyau, le démarrage ou les modules. `xpm`, `xpkg` et `xpm-aur` utilisent un workspace propre et `scripts/repo-cargo.sh` ; `mkxiso` génère l'ISO et `xtask dist` produit les sources avec `SHA256SUMS`, sans être une release signée.

`xinstall` démarre sur tty1 avec autologin root ou depuis le shell ; le mode automatique exige `kavrion.auto=1` ou `xauto=1` et un disque `cidata` avec `x-install.json`. Le configurateur choisit disque, wipe/dualboot, ESP, langue, clavier, timezone, hostname, identifiants, profil `full` ou `core`, bureau (`none`, Sway, Hyprland, Niri, KDE, GNOME), virtualisation, NetworkManager et `extra_packages` (regex), et vérifie l'espace : 10 GiB base + 5 `full` + 15 bureau + 6 virtualisation, en ajustant `MIN_SIZE` en dualboot ; 45 GiB dépasse `full`+Hyprland (30 de racine et 2 d'ESP). `install.sh` valide JSON, UEFI, outils, actifs et espace ; partitionne en GPT (ESP FAT32, racine ext4) ou dualboot ; installe avec xpm en ligne ou depuis les dépôts de laboratoire ; copie noyau, initramfs, scripts et utilitaires ; configure identité, utilisateurs et groupes ; provisionne services et entrées ; nettoie les caches ; valide avec `validate.sh` et seulement alors imprime `KAVRION_INSTALL_DONE`. `validate.sh` couvre montages/UUID, paquets, absence de noyaux Linux, exécutables, layout KBI/systemd-boot, identité, locale, fstab, utilisateur, groupes, services et réseau.

Les E2E documentés montrent la portée et les lacunes. L'offline historique a installé core avec ~210 paquets (36 obligatoires) en ~46–58 s et a démarré en ~28 s ; l'ISO en ligne du 2026-12-20 a terminé core avec 41 paquets et core+`cowsay` avec 42 ; `full`+Hyprland a été validé sur un build antérieur avec 111 paquets et 117 checks et n'a pas été répété sur cette ISO. Le flux interactif reste en suspens dans une VM réelle.

L'ISO en ligne est construite avec `scripts/build-iso-online.sh` : compile outils, noyau UEFI et initramfs et exécute `mkxiso --allow-rootless` avec le profil `mkxiso/profile` ; la sortie va dans `out/kavrion-online/`. Elle n'embarque ni `.xp` ni dépôt local : installe Arch/AUR en ligne et copie noyau, scripts et outils du média. Le noyau live est Linux d'Arch (`linux` + `mkinitcpio-archiso`) parce que Kavrion ne monte pas squashfs/ISO9660 ; l'installé démarre Kavrion. Un hook de branding écrit `os-release`, `issue` et `motd` ; l'instantané montre encore « X Linux » et `ID=xlinux`, et la politique exige de retirer « Linux » des chaînes visibles. Démarrage GRUB UEFI + SYSLINUX BIOS, entrées « install medium » et « autoinstall » (`kavrion.auto=1 xauto=1`) ; ISO ~1,2 GiB. Risques : interaction réelle de xinstall, marque sans « Linux », installateur en ligne robuste, clés/Secure Boot/TPM/reproductibilité, noyau live emprunté, durabilité ext4 sans journal/LUKS/btrfs et matériel réel.

## Conclusions

La chaîne de démarrage exige des contrats explicites entre firmware, chargeur, noyau, initramfs et init, et un rollback testé. L'UKI intègre l'écosystème Linux ; une image propre découple le format en échange de spécification, signature et outillage. L'empaquetage du noyau est une politique système : fournisseur, hooks, ABI de modules et règles *fail-closed* déterminent ce qui est mis à jour et comment on récupère. Les projets comparés montrent des combinaisons viables à coûts différents. Kavrion et X couvrent la chaîne avec KBI, systemd-boot, xpm, politique déclarative, xinstall, ISO en ligne et validation ; restent en suspens l'installateur interactif, la marque tierce du noyau live, la signature de production et la reproductibilité.

---

*Série « La frontière du noyau » : [index](../introduccion-y-metodo/) · précédent : [Graphismes et session Wayland — La frontière du noyau — VIII](../graficos-y-wayland/) · suivant : [Tailles, performance et validation — La frontière du noyau — X](../tamanos-rendimiento-y-validacion/).*
