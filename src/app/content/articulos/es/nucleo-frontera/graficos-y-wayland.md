---
title: "Gráficos y sesión Wayland — La frontera del núcleo — VIII"
description: "Estudio de la pila gráfica y Wayland: DRM/KMS, GEM, dma-buf, evdev, Mesa llvmpipe, sesión, requisitos de escritorio, pruebas, comparativa y caso Kavrion."
keywords: ["DRM/KMS", "GEM", "dma-buf", "Wayland", "evdev", "Mesa llvmpipe", "wl_shm", "logind", "libinput", "framebuffer", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 8
categories: ["Tecnología", "Investigación", "Sistemas operativos", "Gráficos"]
image: "/images/blog/nucleo-frontera-8.webp"
---

# Gráficos y sesión Wayland — La frontera del núcleo — VIII

## Resumen

Esta parte estudia la pila gráfica y la sesión Wayland como frontera entre interfaces genéricas del kernel y política de compositor. Revisa capas, DRM/KMS, GEM, dma-buf/PRIME, render nodes, consola, evdev, Mesa llvmpipe, sesión con `wl_shm`/logind/D-Bus y requisitos por capas para kernels no Linux. Compara Ferrite, Rux, Zinnia, Ferrix, SaeOS, Asterinas, justOS, Scarlet y FreeTNU (instantánea 2026-12-18) y acota Kavrion al corte 2026-12-20.

## 1. Separación kernel/userspace y política de interfaces genéricas

El kernel no implementa Wayland: expone mecanismos genéricos (DRM/KMS, evdev, memfd, epoll, futex, AF_UNIX) y deja D-Bus, logind y seat en userspace. La política evita código de compositor concreto: cualquier sesión Wayland estándar (Hyprland, Sway, labwc, Weston, KDE Plasma, GNOME) debe instalarse con paquetes y arrancar como sesión normal; Hyprland, Quickshell o equisdots son pruebas opcionales, no dependencias del kernel ni de la imagen base. Un fallo se corrige en la interfaz genérica, no con parches por compositor. La imagen base no incluye escritorio por defecto; NVIDIA nativa/KABI Linux queda fuera del MVP (`nvidia.ko`, LinuxKPI, DKMS), con GOP o passthrough como caminos.

La comparación confirma la frontera: Ferrix mantiene `hyprix` y `yserver` en userspace; Scarlet traduce Wayland a SWS con `wayland-bridge` no privilegiado; SaeOS usa Sway; Zinnia, Weston y XFCE; justOS conserva escritorio propio y cliente stock. Redox/Orbital cambia el protocolo, no la separación mecanismo/política.

## 2. Arquitectura de la pila gráfica

```text
Aplicaciones / compositor / toolkits (GTK, Qt, Chromium)
  -> libwayland / EGL / GLES / Vulkan / libxkbcommon / fuentes
    -> Mesa (llvmpipe o driver GPU) + libdrm + GBM + libinput + libseat
      -> Wayland socket, D-Bus, udev, logind/seat, DRM/KMS, evdev, memfd
        -> kernel: DRM core, virtio-gpu 2D, entrada, VFS/sysfs, IPC
          -> hardware: virtio-gpu, GOP/framebuffer, GPU real (fuera del MVP)
```

El socket Wayland es `AF_UNIX` con mensajes y descriptores de buffers; D-Bus coordina sesión y servicios; libdrm envía ioctls a `/dev/dri`; GBM asigna buffers; Mesa elige llvmpipe o driver GPU; libinput lee evdev y enumera vía udev/`sysfs`; libseat habla con logind/seatd para permisos y VT; memfd y shm transportan píxeles. El kernel controla modeset, memoria, sincronización, entrada y eventos. El camino mínimo software es DRM dumb buffers o framebuffer + evdev + memfd/shm + epoll/timerfd + logind/seat o VT directo + D-Bus; la aceleración añade render node, GBM/EGL, dma-buf/PRIME, syncobj y driver GPU.

La amplitud ABI no sustituye la pila: DragonOS y KontsnorOS usan framebuffer sin DRM/Wayland; FreeTNU hace funcionar X11 con framebuffer y bloquea Plasma Wayland por DRM/KMS, render node, memfd, timerfd/signalfd, inotify, uevents y seat; StarryOS usa Xorg fbdev + evdev + dwm; Asterinas mantiene Xorg modesetting + llvmpipe con Wayland abierto.

## 3. DRM/KMS, GEM y memoria gráfica

DRM/KMS gestiona `/dev/dri/card0`, master/drop master, recursos (CRTC, encoder, connector, propiedades y blobs), modos y presentación. El modeset legacy (`SETCRTC`, `PAGE_FLIP`) cubre pruebas simples; KWin y wlroots requieren commits atómicos. `ADDFB2`/`RMFB` y los dumb buffers (`CREATE_DUMB`, `MAP_DUMB`, `DESTROY_DUMB`) dan memoria mapeable por CPU para render software. GEM gestiona handles, `mmap` y cierre; PRIME/dma-buf comparte buffers entre procesos y dispositivos y sostiene `linux-dmabuf`; syncobj añade sincronización explícita; los render nodes (`renderD128`) permiten renderizar sin ser master. Los eventos de page flip/vblank deben llegar por `poll`/eventfd, y VT permite cambiar de sesión. El camino software usa dumb buffers, GEM y shm; render node, GBM/EGL, dma-buf/PRIME y syncobj pertenecen al camino acelerado.

Ferrite es la receta más completa: DRM/KMS/GEM, syncobj, fbcon/simpledrm y pila NVIDIA OpenRM/nvdriver opcional, separada por features. Zinnia integra DRM, evdev y fbcon y ejecuta Weston/XFCE en QEMU y en un ThinkPad E14 G7. Asterinas mantiene `aster-drm` (DRM core, `/dev/dri`, GEM dumb, KMS); Xorg modesetting y llvmpipe funcionan, Wayland sigue en el issue #4070 (2026-10-24) y dma-buf/PRIME en el PR #4518 (2026-12-17). justOS traduce DRM y prueba cliente stock; SaeOS mueve Sway/foot sobre virtio-gpu software; FreeTNU carece de DRM/KMS y render node.

## 4. Consola, entrada, seat y enumeración

La consola de texto en serie y el framebuffer GOP de UEFI hacen de `fbcon` para mensajes tempranos y emergencias, y sirven en sistemas sin compositor o para depuración visual; Zinnia añade fuente y parser ANSI, Ferrite usa fbcon/simpledrm. No reemplazan DRM/KMS en una sesión gráfica.

La entrada es evdev en `/dev/input/event*`: colas por descriptor, timestamps y `EV_SYN`. `EVIOCG*` informa de id, nombre, bits de teclas, relativos y absolutos; LED y force feedback son opcionales. `poll`/`epoll` despiertan a libinput/libseat para teclado, ratón y tableta; `libxkbcommon` es userspace y necesita mmap, keymaps y fuentes. PS/2 y xHCI HID son caminos reales y exigen cubrir los ioctls de libinput.

La enumeración usa `/sys/class/input`, `/sys/class/drm`, `/sys/class/tty`, `uevent` y devtmpfs; udev calcula `ID_INPUT` e `ID_PATH`. logind o seatd aportan `VT_SETMODE`, `KDSKBMODE`, `VT_ACTIVATE`, `VT_EVENT`, ACLs `uaccess` para `/dev/dri/*` y `/dev/input/*`, y sockets en `$XDG_RUNTIME_DIR` con permisos correctos.

## 5. Mesa llvmpipe y renderizado software

llvmpipe es el rasterizador software de Mesa basado en LLVM: da OpenGL/EGL sin GPU y permite validar escritorio en QEMU con virtio-gpu 2D. No necesita render node ni GPU, pero exige `mremap` (Mesa/LLVM), memoria compartida escribible (`MAP_SHARED|PROT_WRITE` en tmpfs), `memfd_create`+sealing, epoll/eventfd/timerfd, futex, hilos, `mmap` de archivos grandes, TLS y señales. La clausura de llvmpipe puede ocupar cientos de MiB de `PT_LOAD` (`libLLVM`, `libgallium`, `libicudata`), por lo que la ventana de usuario y el heap deben dimensionarse.

El camino software basta para arrancar sesiones: Zinnia corre Weston/XFCE sin aceleración; Ferrite parte de llvmpipe + `wl_shm`; SaeOS usa Sway/foot software; Asterinas valida Xorg con llvmpipe; justOS comprueba píxeles con cliente stock. No valida drivers GPU, dma-buf/PRIME, syncobj, `linux-dmabuf` ni rendimiento.

## 6. Sesión Wayland y servicios de escritorio

Una sesión Wayland combina socket en `$XDG_RUNTIME_DIR`, buffers `wl_shm` en memfd/shm con sealing, epoll, `xdg-shell`/`xdg-decoration` y compositor. Operan systemd --user, D-Bus usuario/sistema (dbus-broker), logind con seat, user-manager, user-bus, journald, udev, portales (`xdg-desktop-portal`, `-gtk`, `-hyprland`), PipeWire/WirePlumber y XWayland. Sus fallos suelen revelar bugs de ABI en credenciales, inotify, cgroups, ACLs o timers.

weston-headless, `wayland-info` y un cliente `wl_shm` prueban fontanería, no un escritorio de producto. Rux ejecuta GNOME Shell Wayland (Ubuntu 22.04/24.04, systemd 255) en x86_64 y riscv64; Ferrite empaqueta labwc/wlroots, foot, fuzzel, thunar y Chromium con PKGBUILDs; Zinnia usa Weston/XFCE; Ferrix ofrece `hyprix` y `yserver`; SaeOS usa Sway multi-VT; justOS empaqueta Debian sobre JustFS; Scarlet aísla la traducción en `wayland-bridge`; FreeTNU tiene X11 operativo y Plasma Wayland bloqueado.

## 7. Requisitos para Wayland/X11 en un kernel no Linux (capas 0–3)

| Capa | Requisitos | Papel |
|---|---|---|
| Capa 0 — Fontanería ABI | ELF64, `ld.so`, `PT_INTERP`, static-PIE, auxv; `memfd_create`+sealing, `/dev/shm`; `mmap` compartido, `msync`, `mprotect`, `mremap`; epoll/poll, eventfd/timerfd/signalfd; futex, hilos, TLS, señales, siginfo/altstack; AF_UNIX con `SCM_RIGHTS`, `SO_PEERCRED`, sockets abstractos; inotify; `openat2`/`statx`; `prctl`, capabilities, seccomp; permisos en `$XDG_RUNTIME_DIR` | Base de glibc, libwayland, Mesa, Qt y GLib |
| Capa 1 — DRM/KMS | `card0` con `VERSION`, caps, master; CRTC/encoder/connector/props/blob; `ADDFB2`/`RMFB`, dumb buffers, GEM, mmap; legacy + `ATOMIC`; master/VT (`VT_SETMODE`, `KDSKBMODE`, `VT_ACTIVATE`, `VT_EVENT`); render node, GBM/EGL, dma-buf/PRIME, syncobj; page flip/vblank por `poll`/eventfd | Render software y presentación; aceleración con GPU |
| Capa 2 — Entrada, seat y udev | evdev e ioctls de libinput; `/sys/class/input`, `drm`, `tty`; `uevent`; `ID_INPUT`, `ID_PATH`; logind/seatd, `/dev/tty*`, `VT_*`, ACL `uaccess`; `libxkbcommon` en userspace | Entrada, cambio de sesión y permisos |
| Capa 3 — Sesión y servicios | systemd --user, D-Bus usuario/sistema, `XDG_RUNTIME_DIR`, `XDG_SESSION_TYPE=wayland`, `/run/user/1000`, PAM/logind, journald, portales, PipeWire/WirePlumber, XWayland | Convertir fontanería en escritorio |

La checklist sintetiza FreeTNU, Zinnia, Ferrite, Rux, Ferrix, Scarlet, justOS, SaeOS, Asterinas y Kavrion. Es acumulativa: sin capa 0 los clientes no arrancan; sin DRM/KMS no hay presentación; sin entrada/seat no hay interacción; sin servicios no hay portales, audio ni X11. El mínimo software usa dumb buffers, evdev, memfd/shm, epoll/timerfd, logind/seat o VT directo y D-Bus.

## 8. Estrategia de pruebas y firmas de fallo

Se valida en seis pasos: tests de host de structs DRM, ioctls, VFS y sockets; smokes de kernel (`drm`, `gpu`, `input`, `fbcon`, `compositor`, `mesa`, `wayland`); cliente Wayland stock contra libwayland-client, libxkbcommon, `xdg-shell` y `xdg-decoration` que crea una superficie `wl_shm`, inyecta entrada y verifica píxeles sin depender de un compositor; matriz opcional de compositores (Sway/wlroots, Weston, labwc, KDE Plasma, GNOME) donde cada fallo se corrige en la ABI genérica; hardware/modeset (virtio-gpu, bochs/simpledrm, GOP físico, VT, XWayland); y soak de horas con 4 CPUs sin pánicos ni fugas. Cada prueba registra perfil, aceleración, CPUs, RAM y log, con ABI diferencial contra Linux y controles negativos.

| Síntoma | Causa probable |
|---|---|
| `DRM_IOCTL_MODE_*` devuelve `ENOTTY`/`EINVAL` | Ioctl o propiedad DRM ausente o incorrecta |
| El compositor sale por falta de GBM/EGL/render node | GL hardware no disponible; usar llvmpipe/`wl_shm` |
| libinput no ve dispositivos | Faltan ioctls evdev, `sysfs`, `uevent` o permisos |
| logind rechaza sesión o seat | Credenciales D-Bus, `/proc`, ioctls VT, cgroup o ACL |
| inotify pierde cambios | Clave `(fs_id, ino)`, `CLOSE_WRITE` o `MOVED_*` incompletos |
| timerfd/eventfd pierden wakeups | Entrega de timers o borde de epoll incorrecto |
| D-Bus/GLib cae | Credenciales AF_UNIX/`SCM_RIGHTS` o completion de poll en slot erróneo |
| Pantalla negra tras modeset | Falta `PAGE_FLIP`/evento, master/VT o ruta de presentación |

## 9. Huecos de producción y comparativa entre kernels

Los huecos comunes son: atomic completo con page flip/vblank; render node, GBM, dma-buf/PRIME, syncobj y `linux-dmabuf`; drivers GPU Intel/AMD/NVIDIA fuera del MVP (GOP, simpledrm o passthrough); ACLs/xattrs de dispositivos para logind/seat/portales, con límites en polkit/journal; audio PipeWire y Bluetooth como usuarios de ABI; matriz reproducible de compositores con captura y soak.

| Proyecto | Evidencia y enfoque | Lección |
|---|---|---|
| Ferrite | labwc/wlroots, foot, fuzzel, Chromium; DRM/KMS/GEM, syncobj; NVIDIA OpenRM opcional | Receta software→hardware y empaquetado Arch |
| Rux | GNOME Shell Wayland en Ubuntu 22.04/24.04 (x86_64, riscv64); boot GNOME con 4 CPUs | Sesión completa como compuerta de calidad |
| Zinnia | Weston y XFCE en QEMU y ThinkPad E14 G7; DRM, evdev, fbcon | Wayland/X11 sin aceleración en hardware real |
| Ferrix | `hyprix` (config tipo Hyprland), `yserver` X11, drivers ring 3 | Compositor en userspace y frontera genérica |
| SaeOS | Sway + foot software sobre virtio-gpu, multi-VT | Receta mínima; AGPL-3.0-only |
| Asterinas | `aster-drm`, Xorg modesetting + llvmpipe; Wayland abierto (#4070), dma-buf PR #4518 | DRM en framekernel; dma-buf/PRIME para hardware |
| justOS | `wl-test` con cliente stock y verificación de píxeles | Prueba independiente del compositor |
| FreeTNU | X11 operativo; Plasma Wayland bloqueado por lista de huecos | Checklist práctica de requisitos |
| Scarlet | `wayland-bridge` en userspace traduce a SWS | Aislar traducción de protocolo |

## 10. Caso de estudio: Kavrion y X

Kavrion aplica la política de la sección 1: interfaces Linux genéricas, sin código de compositor, sesiones estándar instalables con xpm, Hyprland/Quickshell/equisdots como pruebas opcionales, sin escritorio por defecto y NVIDIA nativa fuera del MVP (GOP o passthrough). La consola combina texto en serie y framebuffer GOP de UEFI como `fbcon` para mensajes tempranos y emergencias.

En DRM/KMS, `/dev/dri/card0` se expone vía virtio-gpu; el DRM core está en `repos/kernel/src/drm/` y `repos/kernel-gfx/src/drm/`. Implementados o validados: `VERSION`, `GET_CAP`, `SET_CLIENT_CAP`, `SET_MASTER`/`DROP_MASTER`, enumeración `GETRESOURCES`/`GETCRTC`/`GETENCODER`/`GETCONNECTOR`, propiedades (`GETPROPERTY`, `GETPROPBLOB`, atómicas), `ADDFB2`/`RMFB`, `CREATE_DUMB`/`MAP_DUMB`/`DESTROY_DUMB`, handles GEM y offsets `mmap`. `SETCRTC`/`PAGE_FLIP` legacy y parte de `ATOMIC` funcionan; la cobertura atómica completa y master/VT (`AUTH_MAGIC`, gamma, logind/seat, cambio de VT) siguen en evolución. Render node `/dev/dri/renderD128`, dma-buf/PRIME y syncobj quedan fuera del camino software, necesarios para aceleración y `linux-dmabuf`. virtio-gpu cubre comandos 2D (`GET_DISPLAY_INFO`, `RESOURCE_CREATE_2D`, `TRANSFER_TO_HOST_2D`, `RESOURCE_FLUSH`, `SET_SCANOUT`); virgl/venus 3D quedan fuera.

La entrada usa virtio-input y evdev (`/dev/input/event*`) con colas por descriptor, timestamps y `EV_SYN`; `EVIOCG*` cubre id, nombre, bits de teclas/relativos/absolutos y LED/FF opcional, integrados con `poll`/`epoll`, libinput/libseat y teclado, ratón y tableta. PS/2 y xHCI HID son caminos reales y exigen verificar los ioctls de libinput.

Mesa llvmpipe está validado con `mesa-smoke` (LLVM, píxel de prueba correcto). Requiere `mremap`, memoria compartida escribible (`MAP_SHARED|PROT_WRITE` en tmpfs), `memfd_create`+sealing, epoll/eventfd/timerfd, futex, hilos, `mmap` de archivos grandes, TLS y señales; no necesita render node ni GPU. Su clausura puede ocupar cientos de MiB de `PT_LOAD` (`libLLVM`, `libgallium`, `libicudata`); históricamente se amplió la región de usuario a 1 GiB y el heap UEFI a 512 MiB. `wayland-smoke` con `WAYLAND_SMOKE_SHIM=0` valida systemd --user, D-Bus usuario/sistema (dbus-broker), logind/seat, user-manager/user-bus, weston-headless, `wayland-info`, `wl_shm` y cliente de prueba; demuestra infraestructura, no escritorio de producto. Como caso real opcional se probó Hyprland + Quickshell + XWayland con autostart, capas, teclado/ratón/tableta, cursor y captura, enmascarando `swayosd-libinput-backend` cuando correspondía.

Huecos: atomic completo con page flip/vblank; render node, GBM, dma-buf/PRIME, syncobj y `linux-dmabuf`; drivers GPU reales fuera del MVP; ACLs/xattrs de dispositivos para logind/seat y portales; audio/Bluetooth; matriz reproducible de compositores con captura; precisión de `EPOLLET`, deuda de `rseq`/robust list, revisión de `CLOSE_WRITE`/`ftruncate`, sealing y umask/herencia.

## Conclusiones

La pila gráfica separa mecanismo y política: el kernel aporta DRM/KMS, buffers, sincronización, evdev e IPC; compositor, Mesa y servicios viven en userspace. DRM/KMS con dumb buffers, evdev, memfd/shm y seat bastan para validar un escritorio software con llvmpipe y `wl_shm` (Zinnia, Ferrite, SaeOS, justOS, Asterinas). La aceleración exige render node, GBM/EGL, dma-buf/PRIME, syncobj y drivers GPU, salto que Ferrite y Ferrix ilustran. Kavrion cubre sesión genérica, llvmpipe y parte de DRM/KMS; sus huecos atómicos, de sincronización y GPU marcan la distancia a producción.

---

*Serie «La frontera del núcleo»: [índice](../introduccion-y-metodo/) · anterior: [Redes, drivers y hardware — La frontera del núcleo — VII](../red-drivers-y-hardware/) · siguiente: [Arranque, empaquetado y ciclo de vida — La frontera del núcleo — IX](../arranque-empaquetado-e-instalacion/).*
