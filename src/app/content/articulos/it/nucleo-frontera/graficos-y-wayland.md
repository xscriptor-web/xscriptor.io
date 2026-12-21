---
title: "Grafica e sessione Wayland — La frontiera del nucleo — VIII"
description: "Studio della pila grafica e di Wayland: DRM/KMS, GEM, dma-buf, evdev, Mesa llvmpipe, sessione, requisiti desktop, test, comparativa e caso Kavrion."
keywords: ["DRM/KMS", "GEM", "dma-buf", "Wayland", "evdev", "Mesa llvmpipe", "wl_shm", "logind", "libinput", "framebuffer", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 8
categories: ["Tecnologia", "Ricerca", "Sistemi operativi", "Grafica"]
image: "/images/blog/nucleo-frontera-8.webp"
---

# Grafica e sessione Wayland — La frontiera del nucleo — VIII

## Riassunto

Questa parte studia la pila grafica e la sessione Wayland come frontiera tra interfacce generiche del kernel e politica del compositor. Esamina livelli, DRM/KMS, GEM, dma-buf/PRIME, render node, console, evdev, Mesa llvmpipe, sessione con `wl_shm`/logind/D-Bus e requisiti per livello per i kernel non Linux. Confronta Ferrite, Rux, Zinnia, Ferrix, SaeOS, Asterinas, justOS, Scarlet e FreeTNU (istantanea 2026-12-18) e circoscrive Kavrion al taglio 2026-12-20.

## 1. Separazione kernel/userspace e politica delle interfacce generiche

Il kernel non implementa Wayland: espone meccanismi generici (DRM/KMS, evdev, memfd, epoll, futex, AF_UNIX) e lascia D-Bus, logind e seat in userspace. La politica evita codice specifico dei compositor: qualsiasi sessione Wayland standard (Hyprland, Sway, labwc, Weston, KDE Plasma, GNOME) deve installarsi con pacchetti e avviarsi come sessione normale; Hyprland, Quickshell o equisdots sono test opzionali, non dipendenze del kernel né dell'immagine base. Un guasto si corregge nell'interfaccia generica, non con patch per compositor. L'immagine base non include il desktop per impostazione predefinita; NVIDIA nativa/KABI Linux resta fuori dall'MVP (`nvidia.ko`, LinuxKPI, DKMS), con GOP o passthrough come strade.

Il confronto conferma la frontiera: Ferrix mantiene `hyprix` e `yserver` in userspace; Scarlet traduce Wayland in SWS con `wayland-bridge` non privilegiato; SaeOS usa Sway; Zinnia, Weston e XFCE; justOS conserva desktop proprio e client stock. Redox/Orbital cambia il protocollo, non la separazione meccanismo/politica.

## 2. Architettura della pila grafica

```text
Applicazioni / compositor / toolkit (GTK, Qt, Chromium)
  -> libwayland / EGL / GLES / Vulkan / libxkbcommon / font
    -> Mesa (llvmpipe o driver GPU) + libdrm + GBM + libinput + libseat
      -> Wayland socket, D-Bus, udev, logind/seat, DRM/KMS, evdev, memfd
        -> kernel: DRM core, virtio-gpu 2D, input, VFS/sysfs, IPC
          -> hardware: virtio-gpu, GOP/framebuffer, GPU reale (fuori dall'MVP)
```

Il socket Wayland è `AF_UNIX` con messaggi e descrittori di buffer; D-Bus coordina sessione e servizi; libdrm invia ioctl a `/dev/dri`; GBM alloca buffer; Mesa sceglie llvmpipe o driver GPU; libinput legge evdev ed enumera via udev/`sysfs`; libseat parla con logind/seatd per permessi e VT; memfd e shm trasportano pixel. Il kernel controlla modeset, memoria, sincronizzazione, input ed eventi. Il percorso minimo software è DRM dumb buffer o framebuffer + evdev + memfd/shm + epoll/timerfd + logind/seat o VT diretto + D-Bus; l'accelerazione aggiunge render node, GBM/EGL, dma-buf/PRIME, syncobj e driver GPU.

L'ampiezza dell'ABI non sostituisce la pila: DragonOS e KontsnorOS usano framebuffer senza DRM/Wayland; FreeTNU fa funzionare X11 con framebuffer e blocca Plasma Wayland per DRM/KMS, render node, memfd, timerfd/signalfd, inotify, uevent e seat; StarryOS usa Xorg fbdev + evdev + dwm; Asterinas mantiene Xorg modesetting + llvmpipe con Wayland aperto.

## 3. DRM/KMS, GEM e memoria grafica

DRM/KMS gestisce `/dev/dri/card0`, master/drop master, risorse (CRTC, encoder, connector, proprietà e blob), modi e presentazione. Il modeset legacy (`SETCRTC`, `PAGE_FLIP`) copre test semplici; KWin e wlroots richiedono commit atomici. `ADDFB2`/`RMFB` e i dumb buffer (`CREATE_DUMB`, `MAP_DUMB`, `DESTROY_DUMB`) forniscono memoria mappabile dalla CPU per il render software. GEM gestisce handle, `mmap` e chiusura; PRIME/dma-buf condivide buffer tra processi e dispositivi e sostiene `linux-dmabuf`; syncobj aggiunge sincronizzazione esplicita; i render node (`renderD128`) permettono di renderizzare senza essere master. Gli eventi di page flip/vblank devono arrivare via `poll`/eventfd, e il VT permette di cambiare sessione. Il percorso software usa dumb buffer, GEM e shm; render node, GBM/EGL, dma-buf/PRIME e syncobj appartengono al percorso accelerato.

Ferrite è la ricetta più completa: DRM/KMS/GEM, syncobj, fbcon/simpledrm e pila NVIDIA OpenRM/nvdriver opzionale, separata per feature. Zinnia integra DRM, evdev e fbcon ed esegue Weston/XFCE in QEMU e su un ThinkPad E14 G7. Asterinas mantiene `aster-drm` (DRM core, `/dev/dri`, GEM dumb, KMS); Xorg modesetting e llvmpipe funzionano, Wayland è ancora nell'issue #4070 (2026-10-24) e dma-buf/PRIME nella PR #4518 (2026-12-17). justOS traduce DRM e testa il client stock; SaeOS muove Sway/foot su virtio-gpu software; FreeTNU è priva di DRM/KMS e render node.

## 4. Console, input, seat ed enumerazione

La console di testo seriale e il framebuffer GOP di UEFI fungono da `fbcon` per messaggi precoci ed emergenze, e servono in sistemi senza compositor o per il debug visivo; Zinnia aggiunge font e parser ANSI, Ferrite usa fbcon/simpledrm. Non sostituiscono DRM/KMS in una sessione grafica.

L'input è evdev in `/dev/input/event*`: code per descrittore, timestamp e `EV_SYN`. `EVIOCG*` riporta id, nome, bit di tasti, relativi e assoluti; LED e force feedback sono opzionali. `poll`/`epoll` svegliano libinput/libseat per tastiera, mouse e tavoletta; `libxkbcommon` è userspace e richiede mmap, keymap e font. PS/2 e xHCI HID sono percorsi reali e richiedono di coprire gli ioctl di libinput.

L'enumerazione usa `/sys/class/input`, `/sys/class/drm`, `/sys/class/tty`, `uevent` e devtmpfs; udev calcola `ID_INPUT` e `ID_PATH`. logind o seatd forniscono `VT_SETMODE`, `KDSKBMODE`, `VT_ACTIVATE`, `VT_EVENT`, ACL `uaccess` per `/dev/dri/*` e `/dev/input/*`, e socket in `$XDG_RUNTIME_DIR` con permessi corretti.

## 5. Mesa llvmpipe e rendering software

llvmpipe è il rasterizzatore software di Mesa basato su LLVM: fornisce OpenGL/EGL senza GPU e permette di validare il desktop in QEMU con virtio-gpu 2D. Non necessita di render node né GPU, ma richiede `mremap` (Mesa/LLVM), memoria condivisa scrivibile (`MAP_SHARED|PROT_WRITE` in tmpfs), `memfd_create`+sealing, epoll/eventfd/timerfd, futex, thread, `mmap` di file grandi, TLS e segnali. La chiusura di llvmpipe può occupare centinaia di MiB di `PT_LOAD` (`libLLVM`, `libgallium`, `libicudata`), per cui la finestra utente e l'heap vanno dimensionati.

Il percorso software basta per avviare sessioni: Zinnia esegue Weston/XFCE senza accelerazione; Ferrite parte da llvmpipe + `wl_shm`; SaeOS usa Sway/foot software; Asterinas valida Xorg con llvmpipe; justOS verifica pixel con il client stock. Non valida driver GPU, dma-buf/PRIME, syncobj, `linux-dmabuf` né prestazioni.

## 6. Sessione Wayland e servizi desktop

Una sessione Wayland combina socket in `$XDG_RUNTIME_DIR`, buffer `wl_shm` in memfd/shm con sealing, epoll, `xdg-shell`/`xdg-decoration` e compositor. Operano systemd --user, D-Bus utente/sistema (dbus-broker), logind con seat, user-manager, user-bus, journald, udev, portali (`xdg-desktop-portal`, `-gtk`, `-hyprland`), PipeWire/WirePlumber e XWayland. I loro guasti rivelano di solito bug di ABI in credenziali, inotify, cgroup, ACL o timer.

weston-headless, `wayland-info` e un client `wl_shm` testano il plumbing, non un desktop di prodotto. Rux esegue GNOME Shell Wayland (Ubuntu 22.04/24.04, systemd 255) su x86_64 e riscv64; Ferrite impacchetta labwc/wlroots, foot, fuzzel, thunar e Chromium con PKGBUILD; Zinnia usa Weston/XFCE; Ferrix offre `hyprix` e `yserver`; SaeOS usa Sway multi-VT; justOS impacchetta Debian su JustFS; Scarlet isola la traduzione in `wayland-bridge`; FreeTNU ha X11 operativo e Plasma Wayland bloccato.

## 7. Requisiti per Wayland/X11 in un kernel non Linux (livelli 0–3)

| Livello | Requisiti | Ruolo |
|---|---|---|
| Livello 0 — Plumbing ABI | ELF64, `ld.so`, `PT_INTERP`, static-PIE, auxv; `memfd_create`+sealing, `/dev/shm`; `mmap` condiviso, `msync`, `mprotect`, `mremap`; epoll/poll, eventfd/timerfd/signalfd; futex, thread, TLS, segnali, siginfo/altstack; AF_UNIX con `SCM_RIGHTS`, `SO_PEERCRED`, socket astratti; inotify; `openat2`/`statx`; `prctl`, capability, seccomp; permessi in `$XDG_RUNTIME_DIR` | Base di glibc, libwayland, Mesa, Qt e GLib |
| Livello 1 — DRM/KMS | `card0` con `VERSION`, cap, master; CRTC/encoder/connector/prop/blob; `ADDFB2`/`RMFB`, dumb buffer, GEM, mmap; legacy + `ATOMIC`; master/VT (`VT_SETMODE`, `KDSKBMODE`, `VT_ACTIVATE`, `VT_EVENT`); render node, GBM/EGL, dma-buf/PRIME, syncobj; page flip/vblank via `poll`/eventfd | Rendering software e presentazione; accelerazione con GPU |
| Livello 2 — Input, seat e udev | evdev e ioctl di libinput; `/sys/class/input`, `drm`, `tty`; `uevent`; `ID_INPUT`, `ID_PATH`; logind/seatd, `/dev/tty*`, `VT_*`, ACL `uaccess`; `libxkbcommon` in userspace | Input, cambio di sessione e permessi |
| Livello 3 — Sessione e servizi | systemd --user, D-Bus utente/sistema, `XDG_RUNTIME_DIR`, `XDG_SESSION_TYPE=wayland`, `/run/user/1000`, PAM/logind, journald, portali, PipeWire/WirePlumber, XWayland | Trasformare il plumbing in desktop |

La checklist sintetizza FreeTNU, Zinnia, Ferrite, Rux, Ferrix, Scarlet, justOS, SaeOS, Asterinas e Kavrion. È cumulativa: senza il livello 0 i client non partono; senza DRM/KMS non c'è presentazione; senza input/seat non c'è interazione; senza servizi non ci sono portali, audio né X11. Il minimo software usa dumb buffer, evdev, memfd/shm, epoll/timerfd, logind/seat o VT diretto e D-Bus.

## 8. Strategia di test e firme dei guasti

Si valida in sei passi: test di host di struct DRM, ioctl, VFS e socket; smoke del kernel (`drm`, `gpu`, `input`, `fbcon`, `compositor`, `mesa`, `wayland`); client Wayland stock contro libwayland-client, libxkbcommon, `xdg-shell` e `xdg-decoration` che crea una superficie `wl_shm`, inietta input e verifica pixel senza dipendere da un compositor; matrice opzionale di compositor (Sway/wlroots, Weston, labwc, KDE Plasma, GNOME) in cui ogni guasto si corregge nell'ABI generica; hardware/modeset (virtio-gpu, bochs/simpledrm, GOP fisico, VT, XWayland); e soak di ore con 4 CPU senza panici né perdite. Ogni test registra profilo, accelerazione, CPU, RAM e log, con ABI differenziale contro Linux e controlli negativi.

| Sintomo | Causa probabile |
|---|---|
| `DRM_IOCTL_MODE_*` restituisce `ENOTTY`/`EINVAL` | Ioctl o proprietà DRM assente o errata |
| Il compositor esce per mancanza di GBM/EGL/render node | GL hardware non disponibile; usare llvmpipe/`wl_shm` |
| libinput non vede i dispositivi | Mancano ioctl evdev, `sysfs`, `uevent` o permessi |
| logind rifiuta sessione o seat | Credenziali D-Bus, `/proc`, ioctl VT, cgroup o ACL |
| inotify perde cambiamenti | Chiave `(fs_id, ino)`, `CLOSE_WRITE` o `MOVED_*` incompleti |
| timerfd/eventfd perdono wakeup | Consegna dei timer o edge di epoll errato |
| D-Bus/GLib cade | Credenziali AF_UNIX/`SCM_RIGHTS` o completion di poll nello slot errato |
| Schermo nero dopo il modeset | Manca `PAGE_FLIP`/evento, master/VT o percorso di presentazione |

## 9. Lacune di produzione e confronto tra kernel

Le lacune comuni sono: atomic completo con page flip/vblank; render node, GBM, dma-buf/PRIME, syncobj e `linux-dmabuf`; driver GPU Intel/AMD/NVIDIA fuori dall'MVP (GOP, simpledrm o passthrough); ACL/xattr di dispositivi per logind/seat/portali, con limiti in polkit/journal; audio PipeWire e Bluetooth come utenti dell'ABI; matrice riproducibile di compositor con cattura e soak.

| Progetto | Evidenza e approccio | Lezione |
|---|---|---|
| Ferrite | labwc/wlroots, foot, fuzzel, Chromium; DRM/KMS/GEM, syncobj; NVIDIA OpenRM opzionale | Ricetta software→hardware e pacchettizzazione Arch |
| Rux | GNOME Shell Wayland su Ubuntu 22.04/24.04 (x86_64, riscv64); boot GNOME con 4 CPU | Sessione completa come gate di qualità |
| Zinnia | Weston e XFCE in QEMU e ThinkPad E14 G7; DRM, evdev, fbcon | Wayland/X11 senza accelerazione su hardware reale |
| Ferrix | `hyprix` (config tipo Hyprland), `yserver` X11, driver ring 3 | Compositor in userspace e frontiera generica |
| SaeOS | Sway + foot software su virtio-gpu, multi-VT | Ricetta minima; AGPL-3.0-only |
| Asterinas | `aster-drm`, Xorg modesetting + llvmpipe; Wayland aperto (#4070), dma-buf PR #4518 | DRM nel framekernel; dma-buf/PRIME per l'hardware |
| justOS | `wl-test` con client stock e verifica dei pixel | Test indipendente dal compositor |
| FreeTNU | X11 operativo; Plasma Wayland bloccato per lista di lacune | Checklist pratica di requisiti |
| Scarlet | `wayland-bridge` in userspace traduce in SWS | Isolare la traduzione di protocollo |

## 10. Caso di studio: Kavrion e X

Kavrion applica la politica della sezione 1: interfacce Linux generiche, senza codice di compositor, sessioni standard installabili con xpm, Hyprland/Quickshell/equisdots come test opzionali, senza desktop per impostazione predefinita e NVIDIA nativa fuori dall'MVP (GOP o passthrough). La console combina testo seriale e framebuffer GOP di UEFI come `fbcon` per messaggi precoci ed emergenze.

In DRM/KMS, `/dev/dri/card0` è esposto via virtio-gpu; il DRM core è in `repos/kernel/src/drm/` e `repos/kernel-gfx/src/drm/`. Implementati o validati: `VERSION`, `GET_CAP`, `SET_CLIENT_CAP`, `SET_MASTER`/`DROP_MASTER`, enumerazione `GETRESOURCES`/`GETCRTC`/`GETENCODER`/`GETCONNECTOR`, proprietà (`GETPROPERTY`, `GETPROPBLOB`, atomiche), `ADDFB2`/`RMFB`, `CREATE_DUMB`/`MAP_DUMB`/`DESTROY_DUMB`, handle GEM e offset `mmap`. `SETCRTC`/`PAGE_FLIP` legacy e parte di `ATOMIC` funzionano; la copertura atomica completa e master/VT (`AUTH_MAGIC`, gamma, logind/seat, cambio di VT) sono ancora in evoluzione. Render node `/dev/dri/renderD128`, dma-buf/PRIME e syncobj restano fuori dal percorso software, necessari per accelerazione e `linux-dmabuf`. virtio-gpu copre comandi 2D (`GET_DISPLAY_INFO`, `RESOURCE_CREATE_2D`, `TRANSFER_TO_HOST_2D`, `RESOURCE_FLUSH`, `SET_SCANOUT`); virgl/venus 3D restano fuori.

L'input usa virtio-input ed evdev (`/dev/input/event*`) con code per descrittore, timestamp e `EV_SYN`; `EVIOCG*` copre id, nome, bit di tasti/relativi/assoluti e LED/FF opzionale, integrati con `poll`/`epoll`, libinput/libseat e tastiera, mouse e tavoletta. PS/2 e xHCI HID sono percorsi reali e richiedono di verificare gli ioctl di libinput.

Mesa llvmpipe è validato con `mesa-smoke` (LLVM, pixel di test corretto). Richiede `mremap`, memoria condivisa scrivibile (`MAP_SHARED|PROT_WRITE` in tmpfs), `memfd_create`+sealing, epoll/eventfd/timerfd, futex, thread, `mmap` di file grandi, TLS e segnali; non necessita render node né GPU. La sua chiusura può occupare centinaia di MiB di `PT_LOAD` (`libLLVM`, `libgallium`, `libicudata`); storicamente la regione utente è stata ampliata a 1 GiB e l'heap UEFI a 512 MiB. `wayland-smoke` con `WAYLAND_SMOKE_SHIM=0` valida systemd --user, D-Bus utente/sistema (dbus-broker), logind/seat, user-manager/user-bus, weston-headless, `wayland-info`, `wl_shm` e client di test; dimostra l'infrastruttura, non un desktop di prodotto. Come caso reale opzionale si è provato Hyprland + Quickshell + XWayland con autostart, layer, tastiera/mouse/tavoletta, cursore e cattura, mascherando `swayosd-libinput-backend` quando serviva.

Lacune: atomic completo con page flip/vblank; render node, GBM, dma-buf/PRIME, syncobj e `linux-dmabuf`; driver GPU reali fuori dall'MVP; ACL/xattr di dispositivi per logind/seat e portali; audio/Bluetooth; matrice riproducibile di compositor con cattura; precisione di `EPOLLET`, debito di `rseq`/robust list, revisione di `CLOSE_WRITE`/`ftruncate`, sealing e umask/ereditarietà.

## Conclusioni

La pila grafica separa meccanismo e politica: il kernel fornisce DRM/KMS, buffer, sincronizzazione, evdev e IPC; compositor, Mesa e servizi vivono in userspace. DRM/KMS con dumb buffer, evdev, memfd/shm e seat bastano per validare un desktop software con llvmpipe e `wl_shm` (Zinnia, Ferrite, SaeOS, justOS, Asterinas). L'accelerazione richiede render node, GBM/EGL, dma-buf/PRIME, syncobj e driver GPU, salto che Ferrite e Ferrix illustrano. Kavrion copre sessione generica, llvmpipe e parte di DRM/KMS; le sue lacune atomiche, di sincronizzazione e GPU marcano la distanza dalla produzione.

---

*Serie «La frontiera del nucleo»: [indice](../introduccion-y-metodo/) · precedente: [Rete, driver e hardware — La frontiera del nucleo — VII](../red-drivers-y-hardware/) · successivo: [Avvio, pacchettizzazione e ciclo di vita — La frontiera del nucleo — IX](../arranque-empaquetado-e-instalacion/).*
