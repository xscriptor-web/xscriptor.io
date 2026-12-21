---
title: "Sécurité et isolation — La frontière du noyau — V"
description: "Revue du modèle de menaces et des frontières de confiance dans les noyaux : TCB et budget d'unsafe, protections de mémoire, contrôle d'accès, IOMMU, vérification et cas Kavrion."
keywords: ["sécurité des noyaux", "modèle de menaces", "noyau de confiance", "framekernel", "unsafe en Rust", "W^X", "SMEP SMAP UMIP", "seccomp BPF", "capabilities", "IOMMU", "Secure Boot TPM2", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 5
categories: ["Technologie", "Recherche", "Systèmes d'exploitation", "Sécurité"]
image: "/images/blog/nucleo-frontera-5.webp"
---

# Sécurité et isolation — La frontière du noyau — V

## Résumé

Cette partie examine la sécurité d'un noyau comme un problème de frontières : userspace → noyau, noyau → matériel, réseau → noyau, firmware, chaîne de compilation et modules. On y examine le noyau de confiance et le budget d'`unsafe` (monolithique, microkernel, *framekernel*), les protections de mémoire, le contrôle d'accès avec capacités, seccomp BPF et namespaces, l'isolation avec IOMMU, Secure Boot et TPM2, et la vérification avec Kani, Loom, SPIN, Miri, CBMC et fuzzing. On compare Ferrix, Asterinas, Ferrite, Rux, Scarlet et d'autres projets (instantané 2026-12-18), avec une étude de cas circonscrite sur Kavrion (relevé 2026-12-20).

## 1. Modèle de menaces et frontières de confiance

La sécurité s'évalue par les frontières reconnues et les contrôles appliqués à chacune. La principale est userspace → noyau : pointeurs, longueurs, descripteurs, structures ABI et données de réseau ou de périphériques proviennent de contextes non fiables. S'y ajoutent cinq frontières qui restent souvent hors de l'analyse : noyau → matériel par DMA, réseau → noyau dans les parseurs, firmware → noyau, build → artefact et modules → noyau.

| Frontière | Confiance | Contrôle minimal |
|---|---|---|
| userspace → noyau | non fiable | valider pointeurs/longueurs, copies sûres, `EFAULT`, fault recovery |
| noyau → matériel (DMA) | non fiable | IOMMU, valider descripteurs, allowlist de registres |
| réseau → noyau | non fiable | parseurs bornés, longueurs et offsets validés, fuzzing |
| firmware → noyau | semi-fiable | valider ACPI, tables, plages et checksums |
| build → artefact | fiable si signé | toolchain figée, vendor, SBOM, signatures, reproductibilité |
| modules → noyau | confiance limitée | ABI propre versionnée, signatures, moindre privilège, symboles réduits |

La frontière userspace → noyau est formée de centaines d'appels système, d'ioctls, de `/proc`, `/sys`, netlink et sockets, chacun un parseur de données non fiables. Sans IOMMU, un périphérique défectueux écrit en mémoire arbitraire ; le firmware est semi-fiable (carte mémoire, ACPI, RSDP) et se valide ; la chaîne de compilation n'est fiable qu'avec une toolchain figée et des artefacts signés ; les modules exigent une ABI versionnée, une signature et des symboles réduits.

## 2. Noyau de confiance et budget d'`unsafe`

Le noyau de confiance (TCB) est le code dont la défaillance compromet tout le système : tables de pages et TLB, changement de contexte, interruptions, synchronisation de bas niveau, MMIO et DMA, copie validée depuis et vers l'utilisateur, chargement et signature de modules, et démarrage précoce jusqu'à `init`. Tout le reste — VFS, réseau, pilotes de protocole, ordonnancement, appels système et sécurité de haut niveau — peut rester en dehors.

Le monolithique (Linux, BSD, Ferrite, Rux) partage espace et privilèges, obtient des appels directs et paie par un TCB grand. Le microkernel (seL4, Redox, QNX) ne laisse que IPC, ordonnancement et mémoire dans le noyau, avec pilotes et filesystems dans des processus isolés et davantage de changements de contexte. Le *framekernel* (Asterinas, Kavrion) maintient un unique espace d'adresses, concentre l'`unsafe` dans un cadre avec des API sûres et écrit les services en Rust sûr ; il exige un cadre solide (sans *undefined behavior* depuis du code sûr), expressif, minimaliste et efficace, et échoue quand un service a besoin d'un pointeur brut ou d'`unsafe`.

| Projet | TCB et budget d'`unsafe` | Contrôle |
|---|---|---|
| Ferrix | anneaux et rôles ; allowlist MMIO | couches de crates, `Driver`/`Resources`, `register_map!` |
| Ferrite | sans division formelle | lockdep ; suites ABI, parseurs, Loom/Kani |
| Rux | 21 fichiers ; 1,16 % de lignes `unsafe` | `forbid(unsafe_code)` dans 412 fichiers et verrou machine |
| Zinnia | `unsafe` minimal avec modules partagés | avertissement sur concurrence, VM, DMA et vtables |
| Asterinas | OSTD, ~14 % du code (ATC'25) | API sûres, `uaccess`, OSDK, xfstests |
| Kavrion | `unsafe` uniquement dans `kernel-core` et `arch/x86_64` | DAG, `// SAFETY:`, limites 600/800 |

L'audit combine des règles culturelles (`forbid(unsafe_code)`, listes de fichiers, `// SAFETY:`) et des verrous mécaniques qui échouent si `unsafe` apparaît hors de la liste. Ferrix interdit `#[path]` et `#[cfg(target_arch)]` hors de `arch/` et limite le MMIO avec un budget par fichier. Zinnia avertit que moins d'`unsafe` n'équivaut pas à plus de sécurité (synchronisation, mémoire et DMA restent délicats) et a documenté des frictions avec `dyn Trait`/vtables pour VFS/DRM. L'ABI sûre s'appuie sur `copy_from_user`/`copy_to_user` avec validation de plage, de dépassement et de récupération, enveloppée dans des API typées.

## 3. Protections de mémoire et récupération de fautes

W^X régit noyau et userspace : une page n'est pas à la fois inscriptible et exécutable, sauf un JIT qui change la permission dans une mémoire anonyme privée (`libffi`, `ctypes`). Le direct map n'est pas exécutable ; le texte du noyau est RO/X et les données RO/NX. SMEP, SMAP, UMIP et NX empêchent le noyau d'exécuter ou de lire la mémoire utilisateur hors des routines de copie, et les guard pages séparent stacks et mappings critiques.

Une faute dans une copie renvoie `-EFAULT` et ne fait jamais tomber le noyau. Les allocations dans les chemins du noyau sont faillibles ; les refcounts et pins de page cache, `mmap` partagé et DMA doivent être exacts ; les limites par processus et par objet évitent l'épuisement global. KASLR et ASLR ne comptent que s'ils sont actifs et vérifiés dans le code en vigueur. Ferrix documente une VM *higher-half* avec W^X, Rux des stacks de 16 KiB avec guard page et OchraOS KASLR/W^X comme objectifs. KPTI et Spectre/Meltdown restent hors du MVP de Kavrion et sont déclarés comme limite.

## 4. Contrôle d'accès : identifiants, capacités et sandbox

Le modèle classique attribue des identifiants (UID, GID, groupes supplémentaires) et des capacités qui divisent le privilège de root. Les permissions sont vérifiées au point d'usage : lecture, écriture et exécution, propriétaire/groupe/autres, `setuid`/`setgid`, *sticky bit* et capacités. Les *file capabilities* résident dans `security.capability` ; l'ensemble ambiant les conserve après `exec` de fichiers non privilégiés et les *securebits* contrôlent les transitions. Signaux, `reboot`, `chroot` et `setpriority` sont autorisés par UID ou capacité.

seccomp BPF examine le numéro d'appel système et les arguments, avec mode létal ; les flags `ro`, `nosuid`, `nodev`, `noexec` et `nosymfollow` restreignent une arborescence ; `openat2` avec `RESOLVE_*` et `O_NOFOLLOW` limitent les évasions ; les namespaces isolent montage, UTS, PID, utilisateur, réseau et IPC ; cgroup2 limite et comptabilise ; les LSM apportent une politique obligatoire. Un flag ignoré n'isole rien.

DragonOS réunit des fonctions cloud (namespaces, cgroup2, seccomp, eBPF, kprobes, netns/veth/bridges, nftables, vsock, FUSE) sans DRM/Wayland : l'étendue n'équivaut pas à un bureau ni à une isolation vérifiée. Ferrix a conçu les namespaces dès le départ, face au coût de les ajouter sur des tables globales. Les handles avec droits (vibeOS, Scarlet, Ferrix avec neuf objets) valident un index en table et vérifient les droits à chaque usage. Scarlet traduit Wayland dans un processus non privilégié (`wayland-bridge`) et FTL place la compatibilité Linux en userspace.

## 5. Isolation matérielle : IOMMU, DMA, démarrage et modules

L'IOMMU (VT-d, SMMUv3) traduit les adresses DMA et confine chaque périphérique à sa plage ; sans elle, un pilote ou un périphérique défectueux corrompt la mémoire. Les descripteurs et longueurs sont validés, les registres passent par des listes d'autorisation et on ne fait pas confiance au DMA. Le noyau valide ACPI, plages, checksums et son contrat `BootInfo` (magic et version), sans faire confiance au chargeur ni exécuter de données. Secure Boot et TPM2 ajoutent signatures, PCR et récupération ; OVMF avec Secure Boot n'est pas une chaîne de production. La frontière build → artefact exige une toolchain figée, un vendor, une SBOM, des signatures et de la reproductibilité.

| Modèle | Exemples | Isolation | Coût |
|---|---|---|---|
| pilotes dans le noyau | Linux, Ferrite, Rux ; Asterinas avec `Driver<B>`/`ClassDevice<C>`/`Attr<D>` | confiance totale dans le pilote ; TCB grand | performance et simplicité |
| pilotes en userspace + IOMMU | Ferrix (ring 3 avec `Job`), qunix à l'étude, Redox | plantage et redémarrage isolés ; IOMMU obligatoire | anneaux ou IPC, cycle de vie, ABI de pilotes |
| modules à ABI propre | Kavrion KMA, bibliothèques ELF de Zinnia | confiance limitée et signée ; n'isole pas la mémoire | version, signature, compatibilité |
| modules Linux (`.ko`) | hors du MVP de Kavrion | hérite du TCB de Linux | KABI complète et portée énorme |

Ferrix porte les pilotes en *ring 3* : `devmgr` lance chacun comme processus avec `IoMapping` par BAR, `Interrupt` liée à un `Port`, `Vmo` pour le DMA avec domaine IOMMU et `Channel` vers le noyau ; le chemin de données utilise des anneaux partagés et une porte de cloche, et les `Job` permettent de tuer et redémarrer un pilote bloqué. Asterinas réduit les erreurs de classe avec son modèle de périphérique typé (bus, périphérique, classe et attribut sysfs sans *downcasts*). Ferrite applique des politiques conservatrices de *bring-up* : blocklist PCI, NVMe en lecture seule jusqu'à vérification des deux copies GPT, allowlist de commandes administratives et extinction ordonnée en cas de panique. La règle pour les modules est une ABI propre, versionnée, signée et séparée de l'ABI Linux ; charger des `.ko` ou DKMS est un autre projet.

## 6. Vérification, fuzzing et preuve

La vérification priorise ce qui est petit et dangereux : futex, tables de pages, timers, allocateurs et refcounts. Kani et CBMC vérifient les fonctions `unsafe` et les refcounts ; Loom et SPIN modélisent les protocoles de concurrence ; Miri détecte l'*undefined behavior* dans le code pur ; lockdep et les vérifications de débogage surveillent la synchronisation ; le fuzzing couvre les parseurs ELF, cpio, ext4, réseau et ACPI. Aucun ne démontre le noyau complet.

La preuve s'organise par affirmation : un « vert » sans commande, profil, accélération (KVM ou TCG), CPUs, RAM, timeout et log n'est pas une preuve, et un test qui ne peut pas échouer ne prouve rien, d'où les contrôles négatifs. Ferrite combine neuf suites (ABI, audio, réseau, ext4/JBD2, USB, CUDA, lockdep SMP, parseurs et Loom/Kani), comparaison différentielle contre Linux et soak de bureau. Rux ajoute 164 tests Kani, 1.190 tests hôtes, 8 scénarios Loom, 4 modèles SPIN, Miri nocturne, LTP 1.139/1.869, 2.706 cas et 38 divergences enregistrées. Ferrix utilise des verrous de démarrage avec contrôles négatifs, fuzzing et Miri ; Asterinas dispose d'OSDK, `ktest` et xfstests.

## 7. Étude de cas : Kavrion et X

Kavrion adopte un *framekernel* adapté : un seul espace d'adresses, `kernel-core` et `arch/x86_64` comme TCB, `unsafe` uniquement là avec `// SAFETY:` et des API sûres, et une dette circonscrite dans `loader`, les copies et `init` de `kernel/src`. Le workspace compte 14 membres avec un DAG sans cycles ; Rust 2024 avec toolchain 1.100.0, sans crates externes sauf `uefi = "=0.42.0"` vendorisé, sans `unwrap`/`expect`/`todo!`/`unimplemented!` hors des tests et avec des limites de 600/800 lignes.

| Domaine | Implémenté | Dette ou limite |
|---|---|---|
| Mémoire | W^X, direct map NX, SMEP/SMAP/UMIP/NX, guard pages, faute utilisateur → `-EFAULT` | KASLR, *higher-half* et durcissement du TCB à vérifier |
| Accès | caps v3, ambient, securebits, file caps, seccomp BPF (y compris létal), permissions VFS, `openat2` | ACL/xattr complets pour udev/logind/journald ; stats cgroup, `SO_PRIORITY`, `RUSAGE_CHILDREN` en cours de finition |
| Isolation | namespaces mnt/UTS, cgroup2, `O_NOFOLLOW` | PID, user, net et IPC, `ptrace` partiel, LSM et sandbox fort hors du minimum |
| Matériel | IOMMU/VT-d par BDF dans QEMU, descripteurs validés, KBI, Secure Boot/TPM2 dans OVMF+swtpm | isolation DMA stricte par périphérique/pilote |
| Modules | KMA ELF64 `ET_REL` (`.kma.meta`/`.kma.signature`), sans TLS, constructeurs ni W+X ; Ed25519, keyring, révocation, symboles par hash | durcissement, formalisation et rotation des clés ; KMA-M0 à M3 dans QEMU |
| Canaux latéraux | hors du MVP | KPTI et Spectre/Meltdown déclarés comme limite |
| Approvisionnement | toolchain figée, `uefi` vendorisé, CSPRNG ChaCha20 (RDRAND/RDSEED), `getrandom` | SBOM, signatures et reproductibilité en évolution |

KMA est empaqueté comme `kavrion-module-<nombre>` (TOML, `modules.dep`, dépendance de version) ; `kavrion-kernel-policy` utilise le profil `kavrion`, propose `arch-compat`, avertit ou bloque DKMS et bloque les noyaux Linux sauf avec `--force`. Les tests couvrent systemd 262, NetworkManager, dbus-broker et udev, le sandbox avec seccomp/namespaces/file caps, TPM et Secure Boot dans QEMU, KMA avec fixture manipulée, le fuzzing de parseurs et Loom/SPIN/Kani/Miri.

La checklist par livraison exige : (1) copies sûres, `EFAULT`, sans paniques ni fuites ; (2) W^X, guard pages, COW, refcounts et pins ; (3) caps, seccomp et file caps réels, namespaces honnêtes ; (4) descripteurs et tables validés, IOMMU, sans faire confiance au firmware ou au périphérique ; (5) structs avec tests de taille/offset, `errno` correct, fuzzing/LTP/différentiel ; (6) toolchain épinglée, SBOM/signatures, secrets hors du dépôt.

## 8. Limites ouvertes

Aucun modèle n'élimine le risque. Le monolithique paie un TCB grand ; le microkernel déplace le coût vers l'IPC et les protocoles ; le *framekernel* dépend de la solidité de son cadre et du risque que le TCB grandisse. Rust élimine des classes d'erreurs de mémoire dans le code sûr, pas les erreurs logiques, de concurrence, de DMA ni de conception d'`unsafe` ; la vérification formelle couvre des modèles et des primitives, pas le noyau complet. IOMMU, Secure Boot, TPM et isolation DMA ne se démontrent que sur du matériel réel ; les canaux latéraux et la chaîne d'approvisionnement restent souvent hors de la portée initiale.

## Conclusions

La sécurité d'un noyau repose sur des frontières explicites et des contrôles vérifiables : TCB circonscrit avec `unsafe` audité, protections de mémoire, contrôle d'accès au point d'usage, IOMMU et démarrage mesuré, et vérification avec contrôles négatifs. Les projets crédibles publient leur budget d'`unsafe`, leurs tests et leurs limites. Dans Kavrion, les contrôles de base sont éprouvés dans QEMU ; l'isolation DMA stricte, les namespaces restants, `ptrace`, LSM, les canaux latéraux et la vérification de KASLR/TCB restent une dette déclarée.

---

*Série « La frontière du noyau » : [index](../introduccion-y-metodo/) · précédent : [Mémoire, processus et IPC — La frontière du noyau — IV](../memoria-procesos-e-ipc/) · suivant : [Systèmes de fichiers et VFS — La frontière du noyau — VI](../filesystems-y-vfs/).*
