---
title: "Estado del arte: kernels en Rust — La frontera del núcleo — XI"
description: "Revisión de 25 kernels en Rust con ABI Linux o escritorio propio: matriz comparativa, lecciones de Ferrix, Ferrite, Rux, Zinnia y Asterinas, checklist Wayland y brechas abiertas."
keywords: ["kernels en Rust", "ABI Linux", "Wayland", "DRM/KMS", "framekernel", "microkernel", "verificación formal", "IOMMU", "LTP", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 11
categories: ["Tecnología", "Investigación", "Kernels Rust", "Estado del arte"]
image: "/images/blog/nucleo-frontera-11.webp"
---

# Estado del arte: kernels en Rust — La frontera del núcleo — XI

## Resumen

Esta parte revisa qué kernels en Rust implementan una ABI de userspace Linux y/o ejecutan un escritorio real, en especial Wayland, y qué decisiones merecen estudiarse o evitarse. Con instantánea del 2026-12-18, compara 25 proyectos y Kavrion/X como uno más, sintetiza lecciones de los principales y acumula una checklist Wayland en cuatro capas.

## 1. Pregunta de investigación, corte y criterios

La revisión cruza dos ejes: compatibilidad de ABI de userspace (subconjunto Linux, ABI Linux como especificación, ABI propia o multi-ABI) y capacidad de escritorio (compositor Wayland propio, cliente stock sobre DRM, X11, framebuffer o ninguno).

Los datos son instantánea del 2026-12-18 de repositorios y páginas públicas; licencias, estrellas y estado cambian. No se ejecutaron kernels de terceros: sus afirmaciones son las de sus fuentes (código, documentación, artículo ATC'25 de Asterinas, blog de Zinnia del 2026-10-21). Las estrellas de esa fecha —~5.218 en Asterinas, 0 en KontsnorOS, FreeTNU y Lynux— solo indican actividad.

## 2. Matriz comparativa

| Proyecto | Licencia | Estilo | ABI | Userland | Escritorio / Wayland | Mejor lección |
|---|---|---|---|---|---|---|
| **Ferrix** | MIT | Monolítico; drivers ring 3 IOMMU | Subconjunto Linux/glibc | Propio/Debian; btrfs; A/B | `hyprix` Wayland, `yserver` X11, GPU ring 3 | Compositor userspace; drivers reiniciables |
| **Ferrite** | MIT | `no_std` x86_64, UEFI, vDSO | ABI Linux x86_64 (glibc/musl) | Arch/AUR con PKGBUILDs | `labwc` + wlroots; DRM/KMS/GEM, syncobj, NVIDIA | Receta DRM/KMS/GEM; ABI diferencial; hardware seguro |
| **Rux** | MIT | Monolítico Rust multi-arquitectura | ABI Linux especificada: 349 syscalls | Ubuntu 22.04/24.04 GNOME Wayland; OpenHarmony | GNOME Wayland x86_64/riscv64 | LTP, `unsafe` 1,16 % con compuerta, divergencias |
| **Zinnia (Rust)** | BSD-3-Clause | Monolítico modular; drivers ELF en initrd | POSIX + Linux/BSD | Bootstrap Void/xbps | Weston + XFCE en QEMU y ThinkPad E14 G7 | Wayland/X11 real; costes de toolchain |
| **Asterinas** | MPL-2.0 | Framekernel OSTD + servicios seguros | 240+ syscalls; sin módulos Linux | AsterNixOS; self-host Nix/QEMU | `aster-drm`: GEM dumb, KMS, Xorg modesetting; Wayland y dma-buf abiertos | Framekernel, dispositivo tipado, overlayfs, OSDK |
| **Scarlet** | MIT | Kernel Rust + módulos; hipervisor SHV | Multi-ABI: nativa, Linux parcial, Android, xv6 | Debian AArch64; contenedores OCI | SWS propio + `wayland-bridge` userspace | ABI sobre objetos comunes; puente aislado |
| **justOS** | GPL-3.0 | Monolítico Rust; FS/GUI propios | ABI Linux traducida + Wine | Debian/JustFS (glibc, GTK3, Firefox) | Escritorio CPU propio; cliente Wayland stock | `wl-test` + captura; A/B 24 MiB |
| **StarryOS** | Apache-2.0 | Monolítico sobre ArceOS | Compatible Linux vía ArceOS | Alpine rootfs | Xorg + fbdev + evdev + dwm | Subsistemas en crates; rootfs Alpine |
| **SaeOS** | AGPL-3.0-only | Experimental Rust x86_64 | Suficiente para Sway/foot | Imagen propia con libc++, Sway | Sway + foot, virtio-gpu software, multi-VT | Receta mínima Wayland software; licencia AGPL |
| **DragonOS** | GPL-2.0 | Rust para nube/sandbox | ABI Linux; rootfs Ubuntu 24.04 | Ubuntu 24.04; Docker/Cube Sandbox | Solo framebuffer/fbcon | Amplitud cloud (namespaces, cgroup2, seccomp, eBPF, nftables) |
| **KontsnorOS** | GPL-3.0 | Rust POSIX/Linux ABI | 150+ syscalls; primitivas Wine | Arch/Alpine; contenedores | Framebuffer VRAM/fbdoom | Arch arranca con ~150 syscalls; sin DRM/Wayland |
| **OchraOS** | GPL-2.0-only (kernel; SPDX mixto) | Framekernel x86_64 UEFI, SMP, KASLR | Objetivo Linux 6.12 | Arch planificado; A/B EROFS | OchraWM propio planificado | Cercano a Kavrion; hoja de ruta honesta; licencia a revisar |
| **FreeTNU** | BSD-2-Clause | Unix-like Rust x86_64 | ABI propia | tsh, coreutils, tpkg, sysinstall | X11 funciona; Plasma Wayland bloqueado | Checklist kernel para Plasma Wayland |
| **Moss** | MIT | Kernel Rust asíncrono AArch64 | ABI Linux AArch64, 109 syscalls | Arch AArch64, Alpine | Ninguno | `async fn`, `.interruptable()`, EEVDF SMP, 230+ tests |
| **Kerla / FTL** | Incierta (verificar) | Kerla: Rust ABI Linux; FTL: kernel mínimo + capa OS | Compatibilidad Linux | Initramfs/Docker; contenedores/unikernels | Ninguno | FTL separa compatibilidad Linux en userspace |
| **Redox** | MIT | Microkernel Rust | ABI propia + relibc | Userland propio, COSMIC, pkgutils | Orbital (no Wayland) | Coste de drivers/userspace en microkernel |
| **vibeOS** | MIT | Monolítico AArch64 sin dependencias | ABI propia con handles/derechos | Userland propio (~259k líneas) | Compositor propio con damage tracking | Kernel 739 KiB; object model limpio; tests de píxel/entrada |
| **Nyx** | Apache-2.0 | OS Rust x86_64 en portátil real | ABI propia | Userland propio | Meridian + GPU Intel Gen9 propia | Coste real de GPU/Wi-Fi en hardware físico |
| **Lynux** | Sin licencia | Kernel Rust x86_64 | ABI Linux; ext4, SMP | Ubuntu + servidor | Ninguno | No copiar; ideas de tests diferenciales |
| **rukernel** | GPL-2.0 | Framekernel Rust planificado | Especificación Linux 7.3 generada | — | Hoja de ruta | ABI como datos, oráculo diferencial, Verus, presupuesto TCB |
| **FluOS** | Apache-2.0 | Kernel Rust x86_64 | ABI Linux para estáticos musl (~100 syscalls) | zsh/oh-my-zsh/starship | Consola framebuffer | Superficie ABI mínima |
| **IRON OS** | GPL-3.0 | Kernel Rust x86_64/x86-32/AArch64 | ABI Linux para binarios | Runtime/shell/browser propios | `iron-desktop`, no Wayland | Escritorio propio frente a ecosistema |
| **Rabbit** | GPL-2.0 | Kernel Rust x86_64 | Ejecuta binarios Linux | Runtime propio | Sin escritorio | Enfoque sandbox/aplicación |
| **qunix** | Apache-2.0 | Monolítico Rust M0 | ABI Linux planificada | Planificado | Ninguno | Drivers Linux aislados en userspace con IOMMU |
| **Trames runtime** | GPL-3.0 | Capa kernel/OS en userspace sobre otros SO | Syscalls Linux en userspace | Runtime compartido | Servicios Wayland/Vulkan/media userspace | Arquitectura alternativa, no bare metal |
| **Kavrion/X** | GPL-3.0-or-later/comercial | Framekernel Rust; `unsafe` en `kernel-core`/arch | ABI Linux x86_64; sin KABI | Arch/X con xpm/política/xinstall/ISO | Smoke Wayland (DRM/KMS, evdev, llvmpipe), sin escritorio completo | TCB acotado, empaquetado nativo; DRM menos maduro |

## 3. Lecciones de los proyectos de primera línea

### 3.1 Ferrix: personalidad Linux y drivers aislados

Ferrix es un kernel monolítico Rust con arranque 0–12 verificado en x86_64, AArch64 y ARMv7-A y ABI nativa de handles (`Vmo`, `Channel`, `Port`, `Job`). Los drivers corren en ring 3: `devmgr` lanza cada uno como proceso con `IoMapping` por BAR, `Interrupt` ligada a `Port`, `Vmo` para DMA con IOMMU obligatorio y `Channel` al kernel; el camino de datos usa anillos compartidos, no IPC por petición, y los `Job` permiten reiniciar un driver colgado. `hyprix` es un compositor Wayland userspace con configuración estilo Hyprland, `yserver` cubre X11 para Steam/Proton, y btrfs RW en ring 3 se verifica con `btrfs check` tras cientos de cortes de QEMU. Lección: compositor en userspace, kernel genérico y personalidad Linux separable (`linux_abi=off`).

### 3.2 Ferrite: receta de escritorio Arch/Wayland

Ferrite combina kernel `#![no_std]` x86_64, loader UEFI y vDSO (~60k líneas) para x86-64-v3 (x2APIC, TSC-deadline, FSGSBASE, PCID, XSAVES, P/E). Prueba kernel, VM y SMP hasta 24 CPUs con run queues por CPU, robo de trabajo, tickless, VMAs en árbol B, COW, buddy/slab, futex, señales POSIX, epoll/eventfd/timerfd/signalfd/memfd, AF_UNIX, ELF glibc/musl y 2048 PTYs. Su receta Wayland es DRM/KMS/GEM, syncobj, fbcon/simpledrm y pila NVIDIA OpenRM/nvdriver opcional; `ferrite-userland` empaqueta con PKGBUILDs `labwc` + wlroots. `compare.sh` ejecuta el mismo binario en Linux anfitrión y en Ferrite dentro de nueve suites; las políticas de hardware (blocklist PCI, NVMe solo lectura hasta autorizar escritura, allowlist administrativa) son modelo para bring-up.

### 3.3 Rux: ABI como especificación y verificación

Rux trata la ABI Linux como especificación: 349 syscalls, ext4, proc/sys, binder, io_uring; ~454k líneas, 557 archivos en `kernel/src` (~413k, 97 % Rust), x86_64/riscv64/aarch64. LTP 1.139/1.869 y 2.706 casos de kernel. El `unsafe` es 4.427 de 382.803 líneas (1,16 %) en 21 archivos auditados, con compuerta de máquina y 412 archivos `#![forbid(unsafe_code)]`; suma 164 Kani, 1.190 tests de host, 8 Loom, 4 SPIN, Miri nocturno y 38 divergencias registradas. Su scheduler de cola global tiene cinco clases (stop, deadline EDF+CBS, RT, fair, idle); pick 89–98 ns, lock 241–273 ns, contexto 1,23 µs. Boot de GNOME en 2.100 s con 4 CPUs y cero pánicos. Lección: la conformidad ABI se gestiona con medición, compuertas y registro de divergencias.

### 3.4 Zinnia: evidencia en hardware y críticas a Rust

Zinnia demuestra Weston Wayland y XFCE X11 en QEMU y un ThinkPad E14 G7 real, con DRM/KMS, evdev, fbcon, drivers ELF compartidos desde initrd, ACPI vía uACPI y arranque Limine. Su paso a C23 (2026-10-21) documenta costes de Rust: Cargo/rustc para módulos compartidos y targets propios, dependencia de nightly y `-Zbuild-std`, `alloc` sin asignaciones fallibles ni construcción en sitio, stacks de kernel ≥28 KiB (hasta 128 KiB en debug), release citado en 14,60 s en Threadripper 9960X, ~7.390 archivos y 4,0 GiB de build, y `dyn Trait` con interior mutability en VFS/DRM. Advierte que menos `unsafe` no garantiza seguridad: sincronización, scheduler, VM y DMA son delicados. Lección: la prueba en hardware es valiosa; los avisos sobre stacks y vtables aplican a todo kernel Rust.

### 3.5 Asterinas: framekernel y dispositivo tipado

Asterinas es la referencia del framekernel: OSTD confina el `unsafe` (~14 % del código en el artículo ATC'25) y servicios y drivers se escriben en Rust seguro; 240+ syscalls Linux, cuatro arquitecturas (x86_64, aarch64, riscv64, loongarch64), más de 250k líneas, OSDK y `ktest`. Destacan `CortenMM`, `aster-device` con modelo tipado (`Driver<B>`, `ClassDevice<C>`, `Attr<D>`) y sysfs tipado, y `aster-drm` con `/dev/dri`, GEM dumb y KMS, que habilita Xorg con modesetting y llvmpipe. Wayland nativo sigue abierto (issue #4070, 2026-10-24) y dma-buf/PRIME está en progreso (PR #4518, 2026-12-17). Añade overlayfs, propagación de montajes, nueva API de montaje, virtio-fs y self-host. Lección: el framekernel exige APIs sólidas; el dispositivo tipado reduce errores; dma-buf/PRIME es la base de `linux-dmabuf` hardware.

### 3.6 Scarlet, justOS y SaeOS

Scarlet soporta ABI múltiple (nativa, Linux parcial, Android, xv6) sobre objetos comunes, con hipervisor SHV; `wayland-bridge` traduce Wayland en userspace a su compositor SWS, aislando la traducción en un proceso no privilegiado. justOS traduce la ABI Linux (estático y glibc dinámica vía `ld.so`), añade Wine y paquetes Debian sobre JustFS; su escritorio propio se dibuja en CPU y un cliente Wayland stock se prueba con DRM Linux. `test-wayland.sh` (`wl-test` + captura de píxeles) es plantilla independiente del compositor; el A/B de 24 MiB con SHA-256/`BOOT.CTL` y el boot pack de drivers en volumen de solo lectura son reutilizables. SaeOS da la receta mínima: Sway + foot sobre virtio-gpu software, multi-VT y build Nix; su AGPL-3.0-only limita la reutilización a ideas y diseño.

### 3.7 Otros proyectos y aportes específicos

StarryOS usa crates (`starry-process`, `starry-signal`, `starry-vm`) y corre Xorg con fbdev/evdev sobre Alpine. DragonOS cubre nube (namespaces, cgroup2, seccomp, eBPF) sin DRM/Wayland; KontsnorOS arranca Arch/Alpine con 150+ syscalls; FluOS atiende estáticos musl con ~100 syscalls. FreeTNU documenta por qué bloquea Plasma Wayland: DRM/KMS, render node, memfd, timerfd/signalfd, inotify, uevents, seat. Moss usa `async fn` bloqueante, `.await`, impide retener spinlocks al suspender y ofrece `.interruptable()`. vibeOS logra kernel de 739 KiB e imagen de 10,8 MiB, con handles/derechos y compositor con damage tracking. Nyx documenta el coste de GPU Intel Gen9 y Wi-Fi propios; FTL traslada la compatibilidad Linux a userspace. OchraOS, rukernel y qunix exploran framekernel, ABI como datos con Verus y drivers userspace con IOMMU; Lynux carece de licencia y Trames opera en userspace.

## 4. Checklist acumulada para Wayland (capas 0–3)

### 4.1 Capa 0: ABI y fontanería

ELF64, `ld.so`, PIE/static-PIE y `auxv`; `memfd_create` con sealing, `/dev/shm`, `mmap` compartido escribible, `msync` y `mremap`; `epoll`/`poll` con `eventfd`, `timerfd` y `signalfd`; `futex`, hilos, señales y TLS; AF_UNIX con `SCM_RIGHTS`, credenciales, sockets abstractos; `inotify` real, `openat2`/`statx`, `/proc`, `/sys`, `prctl`, capabilities y `seccomp`.

### 4.2 Capa 1: DRM/KMS y buffers

`/dev/dri/card0`, `VERSION`/`GET_CAP`/`SET_CLIENT_CAP`/master; `GETRESOURCES`, CRTC/encoder/connector, propiedades y blobs; `ADDFB2`/`RMFB`, dumb buffers, mmap y GEM handles; `SETCRTC`, `PAGE_FLIP`, eventos, commit atómico; master/VT (`VT_SETMODE`, `KDSKBMODE`, `VT_ACTIVATE`, `VT_EVENT`). Render node, GBM/EGL, dma-buf/PRIME y syncobj solo para aceleración/`linux-dmabuf`; llvmpipe + `wl_shm` basta para empezar.

### 4.3 Capa 2: entrada, seat y servicios

evdev y ioctls de libinput; sysfs/uevent/udev, `/sys/class/input`, `/sys/class/drm`, `/sys/class/tty`; logind/seatd, permisos/ACL, `XDG_RUNTIME_DIR`; systemd --user, D-Bus, journald, portales, PipeWire y XWayland opcional.

### 4.4 Capa 3: sesión y estrategia de pruebas

1. Tests de host para structs, ioctl y ABI.
2. Smoke Wayland genérico (logind/seat/weston-headless/`wl_shm`).
3. Cliente Wayland stock con `wl_shm`, `xdg-shell` y captura de píxeles, sin acoplar a compositor.
4. Matriz opcional de compositores (Sway, Weston, labwc, KDE, GNOME) instalados por paquetes.
5. Matriz de hardware/modeset y soak prolongado.

## 5. Brechas abiertas y oportunidades

- **Wayland nativo en un framekernel de TCB pequeño.** Asterinas aún no lo tiene; Kavrion/X solo tiene un smoke Wayland genérico y DRM menos maduro que Asterinas.
- **Sesiones instalables con paquetes Arch, repositorio firmado e instalador sobre kernel limpio.** Ferrite se acerca con PKGBUILDs; Kavrion/X aporta xpm, política, xinstall e ISO en línea.
- **Validación reproducible de sesión genérica con clientes stock**, sin acoplar a compositor.
- **Contabilidad automática de `ENOSYS`** y triage de logs de systemd, udev y NetworkManager.
- **Conformidad ABI y de filesystems con LTP/xfstests** en un marco reproducible.
- **Hardware físico común.** Casi todos están en QEMU o en una o dos máquinas; Nyx, Ferrix y Zinnia son excepciones. dma-buf/PRIME y GPU acelerada siguen siendo el requisito duro.

## 6. Lecciones transversales y licencias

1. **La ABI amplia no da escritorio.** DragonOS, KontsnorOS, FreeTNU y FluOS ejecutan software Linux sin DRM ni Wayland; quienes corren escritorio dominan DRM/KMS, entrada, shm, AF_UNIX y seat.
2. **El TCB pequeño se acredita con mecanismos verificables.** Listas de permitidos, compuertas de máquina, medición de `unsafe` y verificación formal separan a Rux, Asterinas y Ferrix.
3. **La comparación diferencial con Linux es el oráculo más útil.** Ejecutar el mismo binario u operación en anfitrión e invitado detecta errores de semántica invisibles a tests unitarios.
4. **Cada afirmación necesita una prueba que pueda fallar** y un control negativo que confirme que falla al romper la comprobación.
5. **Las licencias condicionan la reutilización.** MIT, BSD y Apache-2.0 permiten reutilizar con atribución y avisos (Apache incluye concesión de patentes); MPL-2.0 es copyleft por archivo; GPL-2.0-only es incompatible con GPL-3.0-only; AGPL-3.0-only es copyleft fuerte incluso en red; sin licencia no se reutiliza. No es asesoría legal.
6. **Los proyectos creíbles publican límites.** Los maduros declaran «no terminado»; los README con titulares sin tests, releases ni logs no son evidencia.

## 7. Fuentes y verificación

Fuentes públicas consultadas el 2026-12-18 (reverificar licencias y estado):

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

Documentación citada: `docs/desktop-kde-wayland.md` (FreeTNU), `docs/graphics/wayland-bridge.md` (Scarlet), `scripts/test-wayland.sh` y `scripts/linux/wl-test.c` (justOS), `docs/sway.md` (SaeOS), `docs/x11.md` (StarryOS); ATC'25, issues #2938, #3126, #4070 y PR #4518 (Asterinas); blog «Rewriting» de Zinnia (2026-10-21). Kavrion/X usa documentación interna sin URL pública. CottonOS (https://github.com/aryansrao/CottonOS) se excluye por bajo solapamiento y licencia incierta.

## Conclusiones

La evidencia muestra tres resultados. Primero, varios kernels Rust implementan ABI Linux utilizable con TCB distintos: monolito con verificación diferencial (Ferrite), especificación con LTP (Rux), personalidad Linux sobre objetos (Ferrix) y framekernel (Asterinas). Segundo, Wayland o X11 con clientes reales es viable con DRM/KMS, entrada, shm, AF_UNIX y seat, con demostraciones en hardware (Zinnia), NVIDIA (Ferrite), compositor propio (Ferrix) y recetas mínimas (SaeOS). Tercero, ningún proyecto reúne TCB pequeño, Wayland acelerado, paquetes estándar y validación reproducible amplia.

Faltan dma-buf/PRIME y GPU real, validación de sesiones con clientes stock, conformidad ABI/filesystems en marcos locales, triage de `ENOSYS` y hardware físico. Futuros trabajos deben medirlos con pruebas que puedan fallar, comparación con Linux, límites publicados y licencias compatibles.

---

*Serie «La frontera del núcleo»: [índice](../introduccion-y-metodo/) · anterior: [Tamaños, rendimiento y validación — La frontera del núcleo — X](../tamanos-rendimiento-y-validacion/) · siguiente: [Patrones, riesgos y agenda abierta — La frontera del núcleo — XII](../patrones-riesgos-y-agenda/).*
