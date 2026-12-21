---
title: "Graphismes et session Wayland — La frontière du noyau — VIII"
description: "Étude de la pile graphique et de Wayland : DRM/KMS, GEM, dma-buf, evdev, Mesa llvmpipe, session, exigences de bureau, tests, comparatif et cas Kavrion."
keywords: ["DRM/KMS", "GEM", "dma-buf", "Wayland", "evdev", "Mesa llvmpipe", "wl_shm", "logind", "libinput", "framebuffer", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 8
categories: ["Technologie", "Recherche", "Systèmes d'exploitation", "Graphismes"]
image: "/images/blog/nucleo-frontera-8.webp"
---

# Graphismes et session Wayland — La frontière du noyau — VIII

## Résumé

Cette partie étudie la pile graphique et la session Wayland comme frontière entre interfaces génériques du noyau et politique de compositeur. Elle passe en revue les couches, DRM/KMS, GEM, dma-buf/PRIME, render nodes, console, evdev, Mesa llvmpipe, la session avec `wl_shm`/logind/D-Bus et les exigences par couches pour les noyaux non Linux. Elle compare Ferrite, Rux, Zinnia, Ferrix, SaeOS, Asterinas, justOS, Scarlet et FreeTNU (instantané 2026-12-18) et circonscrit Kavrion au relevé 2026-12-20.

## 1. Séparation noyau/userspace et politique d'interfaces génériques

Le noyau n'implémente pas Wayland : il expose des mécanismes génériques (DRM/KMS, evdev, memfd, epoll, futex, AF_UNIX) et laisse D-Bus, logind et seat dans userspace. La politique évite le code de compositeur concret : toute session Wayland standard (Hyprland, Sway, labwc, Weston, KDE Plasma, GNOME) doit s'installer avec des paquets et démarrer comme une session normale ; Hyprland, Quickshell ou equisdots sont des tests optionnels, pas des dépendances du noyau ni de l'image de base. Une défaillance se corrige dans l'interface générique, pas avec des patchs par compositeur. L'image de base n'inclut pas de bureau par défaut ; NVIDIA native/KABI Linux reste hors du MVP (`nvidia.ko`, LinuxKPI, DKMS), avec GOP ou passthrough comme voies.

La comparaison confirme la frontière : Ferrix maintient `hyprix` et `yserver` dans userspace ; Scarlet traduit Wayland vers SWS avec `wayland-bridge` non privilégié ; SaeOS utilise Sway ; Zinnia, Weston et XFCE ; justOS conserve son propre bureau et un client stock. Redox/Orbital change le protocole, pas la séparation mécanisme/politique.

## 2. Architecture de la pile graphique

```text
Applications / compositeur / toolkits (GTK, Qt, Chromium)
  -> libwayland / EGL / GLES / Vulkan / libxkbcommon / polices
    -> Mesa (llvmpipe ou pilote GPU) + libdrm + GBM + libinput + libseat
      -> socket Wayland, D-Bus, udev, logind/seat, DRM/KMS, evdev, memfd
        -> noyau : DRM core, virtio-gpu 2D, entrée, VFS/sysfs, IPC
          -> matériel : virtio-gpu, GOP/framebuffer, GPU réelle (hors du MVP)
```

Le socket Wayland est `AF_UNIX` avec messages et descripteurs de buffers ; D-Bus coordonne session et services ; libdrm envoie des ioctls à `/dev/dri` ; GBM alloue des buffers ; Mesa choisit llvmpipe ou le pilote GPU ; libinput lit evdev et énumère via udev/`sysfs` ; libseat parle à logind/seatd pour les permissions et le VT ; memfd et shm transportent les pixels. Le noyau contrôle modeset, mémoire, synchronisation, entrée et événements. La voie logicielle minimale est DRM dumb buffers ou framebuffer + evdev + memfd/shm + epoll/timerfd + logind/seat ou VT direct + D-Bus ; l'accélération ajoute render node, GBM/EGL, dma-buf/PRIME, syncobj et pilote GPU.

L'ampleur de l'ABI ne remplace pas la pile : DragonOS et KontsnorOS utilisent un framebuffer sans DRM/Wayland ; FreeTNU fait fonctionner X11 avec framebuffer et bloque Plasma Wayland pour cause de DRM/KMS, render node, memfd, timerfd/signalfd, inotify, uevents et seat ; StarryOS utilise Xorg fbdev + evdev + dwm ; Asterinas maintient Xorg modesetting + llvmpipe avec Wayland ouvert.

## 3. DRM/KMS, GEM et mémoire graphique

DRM/KMS gère `/dev/dri/card0`, master/drop master, ressources (CRTC, encoder, connector, propriétés et blobs), modes et présentation. Le modeset legacy (`SETCRTC`, `PAGE_FLIP`) couvre les tests simples ; KWin et wlroots exigent des commits atomiques. `ADDFB2`/`RMFB` et les dumb buffers (`CREATE_DUMB`, `MAP_DUMB`, `DESTROY_DUMB`) donnent une mémoire mappable par le CPU pour le rendu logiciel. GEM gère handles, `mmap` et fermeture ; PRIME/dma-buf partage des buffers entre processus et périphériques et soutient `linux-dmabuf` ; syncobj ajoute une synchronisation explicite ; les render nodes (`renderD128`) permettent de rendre sans être master. Les événements de page flip/vblank doivent arriver par `poll`/eventfd, et le VT permet de changer de session. La voie logicielle utilise dumb buffers, GEM et shm ; render node, GBM/EGL, dma-buf/PRIME et syncobj appartiennent à la voie accélérée.

Ferrite est la recette la plus complète : DRM/KMS/GEM, syncobj, fbcon/simpledrm et pile NVIDIA OpenRM/nvdriver optionnelle, séparée par features. Zinnia intègre DRM, evdev et fbcon et exécute Weston/XFCE dans QEMU et sur un ThinkPad E14 G7. Asterinas maintient `aster-drm` (DRM core, `/dev/dri`, GEM dumb, KMS) ; Xorg modesetting et llvmpipe fonctionnent, Wayland reste dans l'issue #4070 (2026-10-24) et dma-buf/PRIME dans la PR #4518 (2026-12-17). justOS traduit DRM et teste un client stock ; SaeOS fait tourner Sway/foot sur virtio-gpu logiciel ; FreeTNU manque de DRM/KMS et de render node.

## 4. Console, entrée, seat et énumération

La console texte en série et le framebuffer GOP d'UEFI font office de `fbcon` pour les messages précoces et les urgences, et servent dans les systèmes sans compositeur ou pour le débogage visuel ; Zinnia ajoute police et parseur ANSI, Ferrite utilise fbcon/simpledrm. Ils ne remplacent pas DRM/KMS dans une session graphique.

L'entrée est evdev dans `/dev/input/event*` : files par descripteur, timestamps et `EV_SYN`. `EVIOCG*` informe de l'id, du nom, des bits de touches, relatifs et absolus ; LED et force feedback sont optionnels. `poll`/`epoll` réveillent libinput/libseat pour clavier, souris et tablette ; `libxkbcommon` est dans userspace et a besoin de mmap, keymaps et polices. PS/2 et xHCI HID sont des voies réelles et exigent de couvrir les ioctls de libinput.

L'énumération utilise `/sys/class/input`, `/sys/class/drm`, `/sys/class/tty`, `uevent` et devtmpfs ; udev calcule `ID_INPUT` et `ID_PATH`. logind ou seatd apportent `VT_SETMODE`, `KDSKBMODE`, `VT_ACTIVATE`, `VT_EVENT`, des ACL `uaccess` pour `/dev/dri/*` et `/dev/input/*`, et des sockets dans `$XDG_RUNTIME_DIR` avec les bonnes permissions.

## 5. Mesa llvmpipe et rendu logiciel

llvmpipe est le rasteriseur logiciel de Mesa basé sur LLVM : il fournit OpenGL/EGL sans GPU et permet de valider un bureau dans QEMU avec virtio-gpu 2D. Il n'a besoin ni de render node ni de GPU, mais exige `mremap` (Mesa/LLVM), de la mémoire partagée inscriptible (`MAP_SHARED|PROT_WRITE` sur tmpfs), `memfd_create`+sealing, epoll/eventfd/timerfd, futex, threads, `mmap` de gros fichiers, TLS et signaux. La clôture de llvmpipe peut occuper des centaines de MiB de `PT_LOAD` (`libLLVM`, `libgallium`, `libicudata`), c'est pourquoi la fenêtre utilisateur et le heap doivent être dimensionnés.

La voie logicielle suffit à démarrer des sessions : Zinnia fait tourner Weston/XFCE sans accélération ; Ferrite part de llvmpipe + `wl_shm` ; SaeOS utilise Sway/foot logiciel ; Asterinas valide Xorg avec llvmpipe ; justOS vérifie les pixels avec un client stock. Elle ne valide ni les pilotes GPU, ni dma-buf/PRIME, syncobj, `linux-dmabuf`, ni les performances.

## 6. Session Wayland et services de bureau

Une session Wayland combine socket dans `$XDG_RUNTIME_DIR`, buffers `wl_shm` en memfd/shm avec sealing, epoll, `xdg-shell`/`xdg-decoration` et compositeur. Opèrent systemd --user, D-Bus utilisateur/système (dbus-broker), logind avec seat, user-manager, user-bus, journald, udev, portails (`xdg-desktop-portal`, `-gtk`, `-hyprland`), PipeWire/WirePlumber et XWayland. Leurs défaillances révèlent souvent des bugs d'ABI dans les identifiants, inotify, cgroups, ACL ou timers.

weston-headless, `wayland-info` et un client `wl_shm` testent la plomberie, pas un bureau de produit. Rux exécute GNOME Shell Wayland (Ubuntu 22.04/24.04, systemd 255) en x86_64 et riscv64 ; Ferrite empaquette labwc/wlroots, foot, fuzzel, thunar et Chromium avec des PKGBUILDs ; Zinnia utilise Weston/XFCE ; Ferrix offre `hyprix` et `yserver` ; SaeOS utilise Sway multi-VT ; justOS empaquette Debian sur JustFS ; Scarlet isole la traduction dans `wayland-bridge` ; FreeTNU a X11 opérationnel et Plasma Wayland bloqué.

## 7. Exigences pour Wayland/X11 dans un noyau non Linux (couches 0–3)

| Couche | Exigences | Rôle |
|---|---|---|
| Couche 0 — Plomberie ABI | ELF64, `ld.so`, `PT_INTERP`, static-PIE, auxv ; `memfd_create`+sealing, `/dev/shm` ; `mmap` partagé, `msync`, `mprotect`, `mremap` ; epoll/poll, eventfd/timerfd/signalfd ; futex, threads, TLS, signaux, siginfo/altstack ; AF_UNIX avec `SCM_RIGHTS`, `SO_PEERCRED`, sockets abstraits ; inotify ; `openat2`/`statx` ; `prctl`, capabilities, seccomp ; permissions dans `$XDG_RUNTIME_DIR` | Base de glibc, libwayland, Mesa, Qt et GLib |
| Couche 1 — DRM/KMS | `card0` avec `VERSION`, caps, master ; CRTC/encoder/connector/props/blob ; `ADDFB2`/`RMFB`, dumb buffers, GEM, mmap ; legacy + `ATOMIC` ; master/VT (`VT_SETMODE`, `KDSKBMODE`, `VT_ACTIVATE`, `VT_EVENT`) ; render node, GBM/EGL, dma-buf/PRIME, syncobj ; page flip/vblank par `poll`/eventfd | Rendu logiciel et présentation ; accélération avec GPU |
| Couche 2 — Entrée, seat et udev | evdev et ioctls de libinput ; `/sys/class/input`, `drm`, `tty` ; `uevent` ; `ID_INPUT`, `ID_PATH` ; logind/seatd, `/dev/tty*`, `VT_*`, ACL `uaccess` ; `libxkbcommon` dans userspace | Entrée, changement de session et permissions |
| Couche 3 — Session et services | systemd --user, D-Bus utilisateur/système, `XDG_RUNTIME_DIR`, `XDG_SESSION_TYPE=wayland`, `/run/user/1000`, PAM/logind, journald, portails, PipeWire/WirePlumber, XWayland | Transformer la plomberie en bureau |

La checklist synthétise FreeTNU, Zinnia, Ferrite, Rux, Ferrix, Scarlet, justOS, SaeOS, Asterinas et Kavrion. Elle est cumulative : sans couche 0 les clients ne démarrent pas ; sans DRM/KMS pas de présentation ; sans entrée/seat pas d'interaction ; sans services pas de portails, d'audio ni de X11. Le minimum logiciel utilise dumb buffers, evdev, memfd/shm, epoll/timerfd, logind/seat ou VT direct et D-Bus.

## 8. Stratégie de tests et signatures de défaillance

Elle est validée en six étapes : tests hôtes de structs DRM, ioctls, VFS et sockets ; smokes de noyau (`drm`, `gpu`, `input`, `fbcon`, `compositor`, `mesa`, `wayland`) ; client Wayland stock contre libwayland-client, libxkbcommon, `xdg-shell` et `xdg-decoration` qui crée une surface `wl_shm`, injecte de l'entrée et vérifie les pixels sans dépendre d'un compositeur ; matrice optionnelle de compositeurs (Sway/wlroots, Weston, labwc, KDE Plasma, GNOME) où chaque défaillance est corrigée dans l'ABI générique ; matériel/modeset (virtio-gpu, bochs/simpledrm, GOP physique, VT, XWayland) ; et soak de plusieurs heures avec 4 CPU sans paniques ni fuites. Chaque test enregistre profil, accélération, CPU, RAM et log, avec ABI différentielle contre Linux et contrôles négatifs.

| Symptôme | Cause probable |
|---|---|
| `DRM_IOCTL_MODE_*` renvoie `ENOTTY`/`EINVAL` | Ioctl ou propriété DRM absent ou incorrect |
| Le compositeur quitte faute de GBM/EGL/render node | GL matériel indisponible ; utiliser llvmpipe/`wl_shm` |
| libinput ne voit pas les périphériques | Ioctls evdev, `sysfs`, `uevent` ou permissions manquants |
| logind refuse la session ou le seat | Identifiants D-Bus, `/proc`, ioctls VT, cgroup ou ACL |
| inotify perd des changements | Clé `(fs_id, ino)`, `CLOSE_WRITE` ou `MOVED_*` incomplets |
| timerfd/eventfd perdent des wakeups | Livraison de timers ou bord d'epoll incorrect |
| D-Bus/GLib tombe | Identifiants AF_UNIX/`SCM_RIGHTS` ou completion de poll sur le mauvais slot |
| Écran noir après modeset | Manque `PAGE_FLIP`/événement, master/VT ou voie de présentation |

## 9. Lacunes de production et comparatif entre noyaux

Les lacunes communes sont : atomic complet avec page flip/vblank ; render node, GBM, dma-buf/PRIME, syncobj et `linux-dmabuf` ; pilotes GPU Intel/AMD/NVIDIA hors du MVP (GOP, simpledrm ou passthrough) ; ACL/xattrs de périphériques pour logind/seat/portails, avec limites dans polkit/journal ; audio PipeWire et Bluetooth comme utilisateurs de l'ABI ; matrice reproductible de compositeurs avec capture et soak.

| Projet | Preuve et approche | Leçon |
|---|---|---|
| Ferrite | labwc/wlroots, foot, fuzzel, Chromium ; DRM/KMS/GEM, syncobj ; NVIDIA OpenRM optionnel | Recette logiciel→matériel et empaquetage Arch |
| Rux | GNOME Shell Wayland sur Ubuntu 22.04/24.04 (x86_64, riscv64) ; boot GNOME avec 4 CPU | Session complète comme porte de qualité |
| Zinnia | Weston et XFCE dans QEMU et ThinkPad E14 G7 ; DRM, evdev, fbcon | Wayland/X11 sans accélération sur matériel réel |
| Ferrix | `hyprix` (config type Hyprland), `yserver` X11, pilotes ring 3 | Compositeur dans userspace et frontière générique |
| SaeOS | Sway + foot logiciel sur virtio-gpu, multi-VT | Recette minimale ; AGPL-3.0-only |
| Asterinas | `aster-drm`, Xorg modesetting + llvmpipe ; Wayland ouvert (#4070), dma-buf PR #4518 | DRM dans framekernel ; dma-buf/PRIME pour le matériel |
| justOS | `wl-test` avec client stock et vérification des pixels | Test indépendant du compositeur |
| FreeTNU | X11 opérationnel ; Plasma Wayland bloqué par liste de lacunes | Checklist pratique des exigences |
| Scarlet | `wayland-bridge` dans userspace traduit vers SWS | Isoler la traduction de protocole |

## 10. Étude de cas : Kavrion et X

Kavrion applique la politique de la section 1 : interfaces Linux génériques, sans code de compositeur, sessions standard installables avec xpm, Hyprland/Quickshell/equisdots comme tests optionnels, sans bureau par défaut et NVIDIA native hors du MVP (GOP ou passthrough). La console combine texte en série et framebuffer GOP d'UEFI comme `fbcon` pour les messages précoces et les urgences.

En DRM/KMS, `/dev/dri/card0` est exposé via virtio-gpu ; le DRM core est dans `repos/kernel/src/drm/` et `repos/kernel-gfx/src/drm/`. Implémentés ou validés : `VERSION`, `GET_CAP`, `SET_CLIENT_CAP`, `SET_MASTER`/`DROP_MASTER`, énumération `GETRESOURCES`/`GETCRTC`/`GETENCODER`/`GETCONNECTOR`, propriétés (`GETPROPERTY`, `GETPROPBLOB`, atomiques), `ADDFB2`/`RMFB`, `CREATE_DUMB`/`MAP_DUMB`/`DESTROY_DUMB`, handles GEM et offsets `mmap`. `SETCRTC`/`PAGE_FLIP` legacy et une partie d'`ATOMIC` fonctionnent ; la couverture atomique complète et master/VT (`AUTH_MAGIC`, gamma, logind/seat, changement de VT) restent en évolution. Render node `/dev/dri/renderD128`, dma-buf/PRIME et syncobj restent hors de la voie logicielle, nécessaires à l'accélération et à `linux-dmabuf`. virtio-gpu couvre les commandes 2D (`GET_DISPLAY_INFO`, `RESOURCE_CREATE_2D`, `TRANSFER_TO_HOST_2D`, `RESOURCE_FLUSH`, `SET_SCANOUT`) ; virgl/venus 3D restent hors périmètre.

L'entrée utilise virtio-input et evdev (`/dev/input/event*`) avec files par descripteur, timestamps et `EV_SYN` ; `EVIOCG*` couvre id, nom, bits de touches/relatifs/absolus et LED/FF optionnel, intégrés avec `poll`/`epoll`, libinput/libseat et clavier, souris et tablette. PS/2 et xHCI HID sont des voies réelles et exigent de vérifier les ioctls de libinput.

Mesa llvmpipe est validé avec `mesa-smoke` (LLVM, pixel de test correct). Il requiert `mremap`, de la mémoire partagée inscriptible (`MAP_SHARED|PROT_WRITE` sur tmpfs), `memfd_create`+sealing, epoll/eventfd/timerfd, futex, threads, `mmap` de gros fichiers, TLS et signaux ; il n'a pas besoin de render node ni de GPU. Sa clôture peut occuper des centaines de MiB de `PT_LOAD` (`libLLVM`, `libgallium`, `libicudata`) ; historiquement, la région utilisateur a été élargie à 1 GiB et le heap UEFI à 512 MiB. `wayland-smoke` avec `WAYLAND_SMOKE_SHIM=0` valide systemd --user, D-Bus utilisateur/système (dbus-broker), logind/seat, user-manager/user-bus, weston-headless, `wayland-info`, `wl_shm` et un client de test ; il démontre l'infrastructure, pas un bureau de produit. Comme cas réel optionnel, Hyprland + Quickshell + XWayland a été testé avec autostart, couches, clavier/souris/tablette, curseur et capture, en masquant `swayosd-libinput-backend` quand il fallait.

Lacunes : atomic complet avec page flip/vblank ; render node, GBM, dma-buf/PRIME, syncobj et `linux-dmabuf` ; pilotes GPU réels hors du MVP ; ACL/xattrs de périphériques pour logind/seat et portails ; audio/Bluetooth ; matrice reproductible de compositeurs avec capture ; précision d'`EPOLLET`, dette de `rseq`/robust list, revue de `CLOSE_WRITE`/`ftruncate`, sealing et umask/héritage.

## Conclusions

La pile graphique sépare mécanisme et politique : le noyau apporte DRM/KMS, buffers, synchronisation, evdev et IPC ; compositeur, Mesa et services vivent dans userspace. DRM/KMS avec dumb buffers, evdev, memfd/shm et seat suffisent à valider un bureau logiciel avec llvmpipe et `wl_shm` (Zinnia, Ferrite, SaeOS, justOS, Asterinas). L'accélération exige render node, GBM/EGL, dma-buf/PRIME, syncobj et pilotes GPU, saut qu'illustrent Ferrite et Ferrix. Kavrion couvre une session générique, llvmpipe et une partie de DRM/KMS ; ses lacunes atomiques, de synchronisation et de GPU marquent la distance jusqu'à la production.

---

*Série « La frontière du noyau » : [index](../introduccion-y-metodo/) · précédent : [Réseau, pilotes et matériel — La frontière du noyau — VII](../red-drivers-y-hardware/) · suivant : [Démarrage, empaquetage et cycle de vie — La frontière du noyau — IX](../arranque-empaquetado-e-instalacion/).*
