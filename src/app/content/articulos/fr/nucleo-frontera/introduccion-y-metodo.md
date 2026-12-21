---
title: "Conception de noyaux : cadre d'analyse et méthode — La frontière du noyau — I"
description: "Revue de la conception des noyaux : définition et frontière userspace-noyau, critères d'évaluation ABI, TCB et preuves, panorama des modèles, méthode des sources et limites."
keywords: ["conception de noyaux", "frontière userspace-noyau", "ABI de userspace", "KABI", "TCB", "framekernel", "méthodologie de recherche", "niveaux de preuve", "systèmes d'exploitation", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 1
categories: ["Technologie", "Recherche", "Systèmes d'exploitation", "Conception de noyaux"]
image: "/images/blog/nucleo-frontera-1.webp"
---

# Conception de noyaux : cadre d'analyse et méthode — La frontière du noyau — I

## Résumé

Cette première partie établit le cadre d'analyse : ce qu'est un noyau, quelles fonctions minimales il assume et pourquoi la frontière userspace-noyau concentre le risque. On y définit trois critères — contrat ABI observable, TCB petit et auditable, et preuve reproductible —, on résume le panorama des modèles et on décrit la méthode avec les sources A, B et C, les niveaux E1–E5 et des mesures contextualisées. On y déclare les limites et on présente Kavrion et X comme cas d'étude circonscrit.

## 1. Définition et fonctions du noyau

Un noyau est le logiciel privilégié qui sert d'intermédiaire entre le matériel et les processus utilisateur. Il ne se limite pas à exécuter des appels système : il détermine ce que chaque processus peut observer et modifier, comment le CPU est réparti, quelle mémoire est visible et quelles opérations franchissent le privilège. Il en découle cinq fonctions minimales :

- **isolation et multiplexage du CPU** : ordonnancement, changement de contexte, interruptions et minuteurs ;
- **gestion de la mémoire** : traduction des adresses virtuelles, protection des espaces, allocation et récupération des pages ;
- **communication avec l'extérieur** : appels système, signaux, IPC, sockets, fichiers et périphériques ;
- **contrôle d'accès** : identifiants, capacités, permissions et isolation entre processus et conteneurs ;
- **démarrage et arrêt** : firmware, chargement du noyau, initramfs, `init` et transition vers userspace.

Ces fonctions sont indépendantes du langage et du modèle d'organisation ; il convient d'évaluer ce que garantit chaque conception plutôt que la manière dont elle l'implémente.

## 2. La frontière userspace-noyau comme surface non fiable

La frontière critique est userspace → noyau. Toute donnée qui la franchit provient de code sans privilèges et n'est pas fiable : pointeurs, longueurs, descripteurs, structures ABI, messages réseau et données de périphériques. Une conception sûre réduit les opérations qui franchissent la frontière et explicite leurs règles : copies depuis et vers l'utilisateur avec vérification des plages et des débordements, erreurs récupérables (`EFAULT`), défauts de page utilisateur qui terminent le processus et non le noyau, et limites par processus ou par objet.

Cinq autres frontières complètent l'analyse : noyau → matériel (DMA sans IOMMU ni validation de descripteurs), réseau → noyau (parseurs bornés), firmware → noyau (ACPI et sommes de contrôle, données non exécutables), build → artefact (chaîne d'outils figée, SBOM et signatures) et modules → noyau (ABI propre, version, signature et privilège minimal). La partie V les développe.

## 3. Critères d'évaluation : ABI, TCB et preuves

La série évalue les noyaux selon trois critères indépendants du langage et de la popularité.

**Contrat ABI observable.** L'ABI de userspace permet d'exécuter des binaires existants : numéros d'appel système, convention d'appel, layouts, `errno`, flags, ioctls, sémantique de `/proc` et `/sys`, netlink, ELF, signaux et futex. Elle se mesure en exécutant de vrais programmes — glibc, bash, coreutils, systemd, NetworkManager, xpm, Mesa, compositeurs —, pas seulement des tableaux. Le KABI interne de Linux (structures, symboles et modules `.ko`) est instable et constitue un autre objectif : l'ABI de userspace peut être réimplémentée sans code de Linux. L'évaluation exige `-ENOSYS` pour ce qui n'est pas implémenté, de distinguer un stub correct d'une approximation dangereuse, d'enregistrer chaque divergence avec sa raison, son impact, ses tests et sa date, et de ne pas falsifier `uname` ni les versions.

**Noyau de confiance petit et auditable.** Le TCB est le code dont la correction est nécessaire à la sécurité. Le critère exige de montrer où réside l'`unsafe`, quelles API sûres l'encapsulent, quelles barrières automatiques empêchent son extension, quel est son poids et quelles parties disposent d'une vérification formelle ou de modèles de concurrence. Un TCB réduit a besoin d'API solides et d'un contrôle mécanique pour constituer une garantie.

**Preuve reproductible.** Chaque affirmation forte doit pouvoir être retracée jusqu'à un log, une commande ou un test. Un « vert » sans profil, accélération (KVM ou TCG), CPUs, mémoire, timeout et journal n'est pas une preuve. On utilise des contrôles négatifs (casser la vérification et confirmer qu'elle échoue) et l'échelle de la section 5.

## 4. Panorama des modèles d'organisation

Six familles résument les conceptions ; le tableau récapitule l'organisation, les coûts et les exemples, et la partie II développe les modèles, le TCB, les handles avec droits et les compromis.

| Modèle | Organisation | Avantages | Coûts | Exemples |
|---|---|---|---|---|
| Monolithique | Services et pilotes partagent espace et privilèges | Appels directs, performance, démarrage simple | Grand TCB ; un pilote défectueux affecte tout | Linux, BSD, Ferrite, Rux |
| Micronoyau | Seuls IPC, ordonnancement et mémoire dans le noyau ; pilotes et FS en userspace | Isolation et redémarrage des services | Coût de l'IPC, changements de contexte, protocoles | seL4, Redox, QNX |
| Framekernel | Un espace d'adressage ; un cadre encapsule l'`unsafe` ; services en Rust sûr | Performance proche du monolithique, TCB circonscrit, API sûres | Discipline des API et des dépendances ; risque de croissance du TCB | Asterinas, Kavrion |
| Unikernel | Noyau et application liés dans une image | Taille et surface minimales | N'exécute pas d'userspace général ni de bureaux | MirageOS, applications spécialisées |
| Hybride / multi-ABI | Noyau commun avec des personnalités pour plusieurs ABI | Réutilise des objets entre ABI | Traduction et tests multipliés | Scarlet, Windows NT |
| Noyau en userspace | La couche de compatibilité s'exécute sur un autre noyau | Isolation et portabilité | Dépendance de l'hôte ; performance et matériel limités | gVisor, WSL1, FTL |

Les projets réels occupent des positions intermédiaires : Ferrix conserve un noyau monolithique mais déplace les pilotes en ring 3 avec IOMMU ; Asterinas et Kavrion adoptent le framekernel ; Zinnia est modulaire avec des pilotes ELF ; Scarlet combine un noyau natif avec des personnalités Linux, Android et xv6 sur des objets communs. La classification est indicative.

## 5. Méthode, sources et niveaux de preuve

Le compendium sépare trois types de source et deux plans : le cas local et la recherche publique comparée.

| Niveau | Source | Usage | Précautions |
|---|---|---|---|
| A | Code, documentation et mesures locales reproductibles | Architecture, mécanismes, commandes, limites, tailles et tests | La documentation peut être obsolète ; indiquer date, profil, accélération et commande |
| B | Dépôts, documentation publique, releases et checklists | Matrice comparative, patrons, leçons et exigences Wayland/DRM | Chiffres auto-déclarés ; recouper avec tests, releases et logs ; vérifier la licence |
| C | Résumés secondaires, presse et discussions | Découverte initiale | Ne pas utiliser comme preuve unique de capacités ou de performance |

Pour le cas local, on a lu la documentation de référence (architecture, conception par sous-système, standards, roadmap, ADR) et celle de chaque composant ; on a examiné le code lorsque un chiffre ou un comportement critique l'exigeait ; on a examiné les commandes, logs, artefacts et dates des tests ; on a compté les fichiers `.rs` en excluant `target/`, `.git/`, `vendor/`, `.local/` et les outils ayant leur propre workspace ; et on a mesuré les binaires et les images avec `stat`. Le comptage utilise les lignes de fichier — tests intégrés et commentaires inclus — et est daté. La taille de l'ISO inclut le noyau live, l'initramfs, le rootfs squashfs, les chargeurs et les métadonnées, et varie selon le profil, le cache et la date ; un initramfs officiel de 13 KiB ne se compare pas à un live d'Arch de ~236 MiB.

En performance, on utilise `Startup finished in ...` de systemd et le temps mural jusqu'au login dans le log série ; on sépare noyau/initramfs et userspace, et le firmware et le stub sont mesurés avec des marques précoces. Toute mesure indique profil, release/debug, KVM/TCG, CPUs, RAM et rootfs. La comparaison avec Linux exige le même matériel, le même rootfs et les mêmes services, en séparant userspace pur et noyau+init+userspace.

Pour les projets externes, on a combiné la découverte par mots-clés (`rust kernel linux abi compatible`, `wayland kernel language:Rust`), la lecture des README, la vérification de l'identité, de la licence et de la branche par défaut (pertinente dans des réécritures comme Zinnia), la documentation primaire (`ARCHITECTURE`, `TESTING`, `ROADMAP`, `BENCHMARKS`, issues et PRs), l'inspection de l'arbre, la classification en Tier A, Tier B ou adjacent, et l'extraction des leçons.

Les critères de qualité sont la triangulation (code, log ou documentation ; pour les externes, README plus tests ou releases), la traçabilité (chaque chiffre renvoie à une source ; ce qui n'est pas vérifié est signalé), la séparation des niveaux (origine explicite), l'actualité (instantané daté) et la neutralité (également les limites et les échecs).

| Niveau | Définition et exemple | Confiance |
|---|---|---|
| E1 | Mesuré localement et reproductible avec log, comme `Startup finished in 3,8 s` dans une VM | Élevée pour cet environnement ; non généralisable |
| E2 | Test vert dans le dépôt, comme 2797 du workspace ou 729 de `mkxiso` | Élevée pour ce qu'il couvre ; peut ne pas couvrir l'intégration réelle |
| E3 | Documenté sans log, comme les lignes ou la taille d'un binaire dans un README | Moyenne ; vérifier dans le code ou l'artefact |
| E4 | Déclaration externe de capacité, comme « exécute GNOME Wayland » dans un README sans logs | Faible tant qu'elle n'est pas vérifiée par des releases ou des tests |
| E5 | Rumeur ou résumé secondaire | Très faible ; uniquement pour la découverte |

Les chiffres locaux sont étiquetés avec date et contexte E1–E3 ; les externes, comme E3 ou E4 sauf preuve publique forte. La popularité ne mesure pas la pertinence technique : de petits projets de l'instantané apportent des pratiques concrètes.

## 6. Limites, comparabilité et mise à jour

Le relevé de Kavrion et X est du 2026-12-20 ; celui des projets externes, du 2026-12-18. Les deux arbres changent, de sorte que taille, performance et étoiles peuvent devenir obsolètes. Aucun nouveau test n'a été exécuté : on recueille les résultats existants et on mesure les tailles d'arbre et d'artefacts. On n'a pas non plus cloné et exécuté chaque projet externe ; les capacités auto-déclarées sont recoupées avec des sources primaires, des tests, des releases et des limites explicites, mais les tableaux sont indicatifs, pas des audits juridiques.

La comparabilité est limitée : les critères de « noyau », « userland » et « prend en charge Wayland » varient, et les métriques de lignes dépendent de l'inclusion éventuelle des tests, des commentaires ou des outils. Les licences sont résumées en SPDX selon les métadonnées ; avant de réutiliser du code, il faut consulter `LICENSE` et `NOTICE`. Aucun secret ni donnée d'infrastructure n'est publié.

La mise à jour est une procédure fixe : détecter un changement d'architecture, de performance, de tests, de release ou d'état ; corriger le chiffre dans le document thématique ; ajouter date et commande ; mettre à jour l'état et les risques ; vérifier les liens ; et enregistrer les nouvelles sources avec leur date. Une affirmation est vérifiée lorsqu'il existe une procédure reproductible, un environnement et un log, un test qui échoue si la fonctionnalité se casse — idéalement avec contrôle négatif —, des limitations écrites et, pour les externes, une source primaire avec tests ou release.

## 7. Cas d'étude : Kavrion et X

Kavrion et la distribution X sont un cas d'étude circonscrit, avec des données mesurées localement et des limites propres. Ils ne sont ni le sujet unique ni le cadre de jugement pour d'autres projets ; les critères s'appliquent aussi à Linux, BSD, seL4, QNX, Redox, Asterinas, Ferrix, Ferrite, Rux, Zinnia, Scarlet et justOS.

| Aspect | Données de l'instantané 2026-12-20 |
|---|---|
| Noyau | Kavrion, écrit en Rust |
| Modèle | Framekernel : un espace d'adressage ; TCB dans `kernel-core` et `arch/x86_64` ; services en Rust sûr |
| Contrat | ABI de userspace Linux x86_64 ; n'implémente pas le KABI interne de Linux et ne charge pas de modules `.ko` |
| Distribution | X |

La comparaison avec d'autres projets s'appuie sur des sources publiques ; les affirmations sur Kavrion, sur le code, la documentation et des mesures locales. Le cas illustre des décisions avec des preuves locales et n'extrapole pas les conclusions à tous les noyaux. Les parties suivantes développent chaque couche de la conception et se concluent par l'état de l'art, des patrons et un agenda.

## Conclusions

Le cadre proposé sépare trois questions souvent confondues : quel contrat le noyau offre-t-il au userspace, quel code doit être correct pour soutenir la sécurité et quelle preuve étaye chaque affirmation. La frontière userspace-noyau est le point de risque le plus élevé et le critère pratique pour juger les conceptions : un TCB réduit exige des API sûres solides et expressives, et une ABI étendue exige d'exécuter de vrais programmes avec une sémantique correcte. La méthode des sources A/B/C, les niveaux E1–E5 et des mesures contextualisées comparent des projets de maturité inégale sans transformer des chiffres auto-déclarés en faits. Les limites sont explicites : instantané daté, absence de nouvelles campagnes de tests et comparabilité partielle. La partie II entre dans les modèles d'organisation, la frontière de confiance, les handles avec droits et leurs compromis.

**Parties de la série**

1. [Conception de noyaux : cadre d'analyse et méthode — La frontière du noyau — I](../introduccion-y-metodo/) — Ce qu'est un noyau, quels problèmes il résout, avec quels critères il est évalué et comment on a enquêté ; portée et méthode de la série.
2. [Modèles d'organisation et frontière de confiance — La frontière du noyau — II](../modelos-de-kernel-y-frontera-de-confianza/) — Comparaison des modèles d'organisation, noyau de confiance, handles et droits, et compromis entre performance, isolation et vérifiabilité.
3. [ABI, appels système et compatibilité — La frontière du noyau — III](../abi-syscalls-y-compatibilidad/) — Ce qu'est l'ABI de userspace, comment le contrat Linux x86_64 est implémenté, niveaux L0–L6, ENOSYS honnête et vérification de compatibilité.
4. [Mémoire, processus et IPC — La frontière du noyau — IV](../memoria-procesos-e-ipc/) — Mémoire physique et virtuelle, page cache, processus et threads, signaux, ordonnancement, IPC et mécanismes d'isolation.
5. [Sécurité et isolation — La frontière du noyau — V](../seguridad-y-aislamiento/) — Modèle de menaces, TCB et unsafe, protections mémoire, contrôle d'accès, IOMMU et méthodes de vérification.
6. [Systèmes de fichiers et VFS — La frontière du noyau — VI](../filesystems-y-vfs/) — VFS, résolution de chemins et montages, ext4, tmpfs, overlay, cohérence, page cache, permissions et notifications.
7. [Réseau, pilotes et matériel — La frontière du noyau — VII](../red-drivers-y-hardware/) — Pile réseau et TCP/IP, DHCP et netlink, modèles de pilotes, modules KMA, IOMMU/DMA et tests matériels.
8. [Graphismes et session Wayland — La frontière du noyau — VIII](../graficos-y-wayland/) — DRM/KMS, GEM, evdev, Mesa llvmpipe, session Wayland, exigences de bureau et comparaison entre noyaux.
9. [Démarrage, empaquetage et cycle de vie — La frontière du noyau — IX](../arranque-empaquetado-e-instalacion/) — UEFI, initramfs, formats d'image, empaquetage, installateur, ISO en ligne, mise à jour et cycle de vie.
10. [Tailles, performance et validation — La frontière du noyau — X](../tamanos-rendimiento-y-validacion/) — Mesure des tailles, du démarrage et des performances ; pyramide de tests, ABI différentielle, fuzzing et reproductibilité.
11. [État de l'art : noyaux Rust — La frontière du noyau — XI](../estado-del-arte-kernels-rust/) — Ferrix, Ferrite, Rux, Zinnia, Asterinas, Scarlet, justOS et d'autres : comparaison, leçons et écarts pour exécuter des bureaux.
12. [Patrons, risques et agenda ouvert — La frontière du noyau — XII](../patrones-riesgos-y-agenda/) — Patrons et antipatrons, risques ouverts, agenda de recherche, glossaire, licences et conclusions.

---

*Série « La frontière du noyau » : [index](../introduccion-y-metodo/) · suivant : [Modèles d'organisation et frontière de confiance — La frontière du noyau — II](../modelos-de-kernel-y-frontera-de-confianza/).*
