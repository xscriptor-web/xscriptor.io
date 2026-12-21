---
title: "ABI, syscalls y compatibilidad — La frontera del núcleo — III"
description: "Análisis de la ABI de userspace frente a la KABI, del contrato Linux x86_64 —syscalls, estructuras, errno, ioctls, vDSO y ELF—, de los niveles L0–L6, la política de ENOSYS y la verificación diferencial."
keywords: ["ABI de userspace", "KABI", "syscalls Linux x86_64", "compatibilidad Linux", "niveles L0–L6", "ENOSYS", "vDSO", "ELF", "LTP", "pruebas diferenciales", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 3
categories: ["Tecnología", "Investigación", "Sistemas operativos", "ABI y compatibilidad"]
image: "/images/blog/nucleo-frontera-3.webp"
---

# ABI, syscalls y compatibilidad — La frontera del núcleo — III

## Resumen

Esta parte separa la ABI de userspace de la KABI interna y descompone el contrato Linux x86_64 en sus elementos observables: numeración de syscalls, convención de llamada, estructuras `#[repr(C)]`, `errno`, flags, `ioctl`, señales, `futex`, pseudo-filesystems, netlink y ELF. Se revisan los niveles de madurez L0–L6, la política de errores honestos y registro de divergencias, la identidad visible frente a la de compatibilidad, la superficie de llamadas por áreas y los métodos de verificación; se comparan las estrategias de Rux, Ferrite, Zinnia, justOS, Scarlet, Asterinas y Ferrix, y se acota el caso de Kavrion. Datos externos: instantánea 2026-12-18; Kavrion: corte 2026-12-20.

## 1. ABI de userspace y KABI: dos contratos distintos

Un kernel puede ejecutar binarios Linux sin compartir código con Linux. Lo que el userspace observa —números de llamada, convención de registros, diseños de estructuras, códigos de error, semántica de flags y efectos secundarios— constituye la ABI de userspace. La KABI es el contrato interno de Linux: organización de sus estructuras, símbolos exportados y formato de módulos `.ko`. La primera es estable y observable; la segunda cambia entre versiones y obliga a emular un modelo de kernel ajeno, con su modelo de memoria, bloqueos y dispositivos.

| Estrategia | Qué hace | Ejemplos | Riesgo principal |
|---|---|---|---|
| Reimplementación directa de syscalls | Implementa la interfaz Linux nativa sobre objetos propios | Ferrite, Rux, Asterinas, Kavrion | Superficie amplia y semántica con matices |
| Traducción a objetos nativos | Cada llamada Linux se traduce a primitivas propias | justOS, Scarlet | Doble modelo mental; flags y errores |
| Capa de personalidad | Módulo ABI separado del núcleo | Scarlet (`abi-*`) | Más pruebas y límites entre capas |
| ABI como especificación generada | Tablas derivadas de fuentes Linux y oráculo diferencial | rukernel (diseño) | Dependencia de la fuente y cobertura incompleta |
| Libc propia y portes | Construye un userland propio | Ferrix (`ferrousli`), Redox (`relibc`) | No ejecuta el ecosistema binario existente sin trabajo extra |

La compatibilidad se mide ejecutando programas reales como glibc, bash, coreutils, systemd, NetworkManager, xpm, Mesa y compositores; el escritorio ejerce combinaciones de flags, errores y estados que solo aparecen en carga real.

## 2. Elementos del contrato Linux x86_64

El contrato se descompone en piezas verificables:

- **Numeración y despacho.** Cada syscall tiene un número fijo por arquitectura; en x86_64 las tablas de Rux se apoyan en `asm-generic`. La tabla debe coincidir con la del sistema que compiló el binario, sin reutilizar números para semánticas distintas.
- **Convención de llamada.** El número viaja en `rax`; los argumentos, en `rdi`, `rsi`, `rdx`, `r10`, `r8` y `r9`; el retorno, en `rax`. Las llamadas se invocan con `syscall` y retornan por `sysret`. Un error se comunica como valor negativo del rango `-4095..-1`, no como una bandera separada.
- **Estructuras.** Las estructuras compartidas usan `#[repr(C)]` y se contrastan con `size_of`/`offset_of` contra la definición de Linux x86_64. UAPI tipada y una única conversión de `errno` interno a retorno negativo (patrón de Ferrite y Rux) evitan divergencias silenciosas con glibc y systemd.
- **Errores y flags.** `EINTR`, `EAGAIN`, `EEXIST`, `ENOTTY` o `EINVAL` forman parte del contrato observable. Flags como `O_CLOEXEC`, `O_NONBLOCK`, `SA_RESTART`, `CLONE_*`, `SO_*`, `RESOLVE_*`, `EPOLLET` y `EPOLLONESHOT` cambian el comportamiento y no pueden ignorarse.
- **`ioctl`.** Cada petición es un número codificado; un código desconocido debe devolver `ENOTTY` y no un éxito o un error genérico. Un caso concreto es `SIOCOUTQ`, cuyo `ENOTTY` dbus-broker interpreta como fatal.
- **Señales y `futex`.** Entrega, bloqueo, suspensión, `siginfo`, pila alternativa y retorno de manejador son contrato; `futex` es la base de pthreads y de los compositores.
- **Pseudo-filesystems y netlink.** `/proc` y `/sys` son texto con formato consumido por systemd, udev y NetworkManager; netlink exige ACK, `nlmsg_pid` y tolerancia al padding. El cargador ELF completa el cuadro.

## 3. Niveles de compatibilidad L0–L6

Para ordenar el progreso se emplea una escala de madurez basada en el software que el kernel es capaz de ejecutar. Cada nivel añade interfaz y semántica; los saltos no son intercambiables.

| Nivel | Objetivo | Qué demuestra |
|---|---|---|
| L0 | `busybox` estático | Syscalls base, cargador ELF, initramfs |
| L1 | `bash` y coreutils con glibc | TLS, vDSO, señales, `statx`, `/proc` |
| L2 | gestor de paquetes y red | Filesystem real, xattrs, sockets, TLS, GPG |
| L3 | systemd como PID 1 | cgroups, namespaces, netlink, nueva API de montaje |
| L4 | escritorio | DRM/KMS, entrada, Wayland/X11, Mesa software |
| L5 | GPU acelerada | Driver real, firmware, render node |
| L6 | módulos Linux/NVIDIA | KABI Linux, fuera del alcance de la mayoría |

La evidencia comparada encaja con la escala: KontsnorOS ejecuta Arch/Alpine con 150+ syscalls y framebuffer, y FluOS cubre binarios musl estáticos con ~100 llamadas; Zinnia, Ferrite, Rux y Ferrix documentan sesiones Wayland o X11 (L4); L5 exige drivers GPU con firmware, como el motor Gen9 de Nyx o la pila NVIDIA opcional de Ferrite; L6 implica cargar módulos de Linux, que la mayoría de los kernels Rust no asume.

## 4. Política de errores, divergencias e identidad

La política de errores sigue tres reglas: devolver `-ENOSYS` para lo no implementado, nunca un éxito falso; distinguir un stub correcto de una aproximación peligrosa; y clasificar cada `ENOSYS` observado en logs entre implementar, sustituir por el stub adecuado o documentar como benigno. Cada divergencia deliberada respecto a Linux se registra con motivo, impacto, pruebas afectadas y fecha. Rux mantiene 38 entradas de ese tipo como memoria institucional de la compatibilidad.

La identidad se separa en dos capas. La capa de compatibilidad la consumen libc, systemd y scripts: `uname(2)` con `SYSNAME=Linux`, `/proc/version` y `/proc/sys/kernel/{ostype,osrelease,version}`. La capa de distribución —`/etc/os-release`, `/usr/lib/os-release`, `/etc/issue`, MOTD y login— presenta la marca propia. Falsificar una versión de Linux para ocultar avisos de systemd, como el taint `old-kernel` que provoca una versión `0.1.0`, rompe la confianza de la identidad; lo correcto es documentar la excepción y mantener el aviso.

| Fuente | Consumidor típico | Capa |
|---|---|---|
| `uname(2)` | libc, systemd, scripts | ABI del kernel |
| `/proc/version`, `/proc/sys/kernel/*` | utilidades de userspace | ABI del kernel |
| `/etc/os-release`, `/usr/lib/os-release` | login, herramientas de distribución | Distribución |
| `/etc/issue`, MOTD | consola de acceso | Presentación |

## 5. Superficie de syscalls por áreas

| Área | Llamadas representativas | Exigencia semántica |
|---|---|---|
| Procesos, hilos y señales | `clone`/`clone3`, `fork`, `vfork`, `execve`, `wait4`/`waitid`, `pidfd`, `rt_sig*`, `signalfd` | Flags `CLONE_*`, herencia, `siginfo`, `SA_RESTART` |
| Memoria | `brk`, `mmap`, `munmap`, `mprotect`, `mremap`, `madvise`, `msync`, `memfd_create` | COW, demand paging, sealing, coherencia |
| Archivos y montaje | `openat`, `openat2`, `statx`, `getdents64`, `*at`, xattrs, `fsopen`/`fsconfig`/`fsmount`/`move_mount` | Resolución, permisos, atomicidad |
| Red e IPC | `socket`, `AF_UNIX`, `AF_INET`, `AF_NETLINK`, `sendmsg`/`recvmsg`, `epoll`, `eventfd`, `timerfd` | Credenciales, `SCM_RIGHTS`, edge-triggered |
| Sistema, tiempo y control | `uname`, `sysinfo`, `getrandom`, `clock_*`, capabilities, `seccomp`, `ioctl` | Identidad, CSPRNG, filtros |

La amplitud no equivale a capacidad de escritorio. DragonOS cubre namespaces, cgroup2, seccomp, eBPF y netns sin DRM ni Wayland; Rux declara 349 syscalls, Asterinas más de 240, Moss 109 en AArch64 y KontsnorOS 150+, mientras el software de escritorio depende de un subconjunto muy concreto y de su semántica exacta.

## 6. vDSO, tiempo, ELF y pseudo-filesystems

Una vDSO expone `clock_gettime`, `gettimeofday`, `time` y `getcpu` en una página de datos compartida entre kernel y userspace, con protocolo de secuencia; si no existe, las syscalls equivalentes deben mantener el resultado. El tiempo se calibra con TSC, HPET o LAPIC, y los temporizadores POSIX y `nanosleep` deben ser reales, no esperas activas.

El cargador ELF64 debe cubrir `PT_LOAD`, `PT_INTERP` para `ld.so`, PIE/`ET_DYN` con bias, static-PIE, `auxv` con `AT_RANDOM`, `AT_EXECFN`, `AT_PLATFORM` y `AT_SYSINFO_EHDR`, y un stack inicial alineado. En pseudo-filesystems, `/proc` publica estados reales, `/sys` ofrece symlinks, atributos y `uevent` escribible, y `/dev` aporta devtmpfs, consolas, PTYs y `/dev/shm`; no conviene forzar solo lectura si systemd escribe, y `statx` debe informar `STATX_ATTR_MOUNT_ROOT` con `st_dev`/`st_rdev` coherentes.

## 7. Verificación de compatibilidad y errores que enseñan

La verificación combina tests de host para estructuras y parsers, tests en invitado para syscalls, comparación diferencial del mismo binario en Linux anfitrión y en el kernel objetivo —salida, `errno`, campos y efectos— y subconjuntos de LTP (`syscalls/`, `fs/`, `mm/`, `sched/`). Ferrite usa esa comparación en `compare.sh`; Rux reporta 1.139/1.869 casos LTP, 2.706 casos propios y 38 divergencias registradas; Moss emplea `usertest`. `strace` y logs reales indican qué implementar en lugar de adivinar.

| Caso | Causa | Lección |
|---|---|---|
| `poll`/`epoll`/deadlines | Completion en el slot del hilo llamante | Asociar la espera al líder del grupo (`resource_slot_for`) |
| `/proc/<pid>/status` | Máscaras `SigPnd`, `SigBlk` vacías | Publicar estado real; systemd fallaba al arrancar |
| `brk` shrink | No liberaba frames totalmente libres | Corrupción de heap en PID 1 |
| `mremap` ausente | Mesa y LLVM dependen de ella | El triage de `ENOSYS` guió su implementación |
| AF_UNIX | `SEQPACKET`, sockaddr sin NUL, `SCM_RIGHTS` superficial, `SIOCOUTQ` con `ENOTTY` | dbus-broker y systemd-coredump exigen el detalle |
| Static-PIE y `ld.so` | `ET_DYN` sin `PT_INTERP` sin bias ni `auxv` completo | `ldconfig` y glibc dinámico dependen de ello |
| Netlink ACK | `nlmsg_pid` y padding incorrectos | iproute2 y NetworkManager fallan |

## 8. Comparativa entre enfoques

| Proyecto | ABI | Estrategia y userland | Lección de compatibilidad |
|---|---|---|---|
| Rux | Linux como especificación (349 syscalls) | Ubuntu 22.04 GNOME y 24.04 con systemd | LTP en invitado, divergencias registradas |
| Ferrite | Linux x86_64 directa (glibc/musl) | Estilo Arch con PKGBUILDs, labwc | Suite diferencial y self-host como estrés |
| Zinnia | POSIX + extensiones Linux/BSD | Bootstrap propio tipo Void/XFCE | Módulos ELF compartidos y coste de toolchain |
| justOS | Traducción Linux + Wine | Paquetes Debian sobre JustFS | Prueba de cliente Wayland stock |
| Scarlet | Multi-ABI sobre objetos comunes | Bundles Debian/Android, `wayland-bridge` | Aislar la traducción en userspace |
| Asterinas | 240+ syscalls Linux, sin módulos Linux | AsterNixOS, OSDK | Framekernel; Wayland aún abierto |
| Ferrix | Subconjunto Linux + ABI nativa | Userland propio y binarios Debian | Personalidad Linux separable para medir su coste |
| Moss | Linux AArch64, 109 syscalls | Arch/Alpine AArch64 | `async fn` en syscalls bloqueantes |

## 9. Caso de estudio: Kavrion y X

Kavrion reimplementa la ABI de userspace de Linux x86_64 y no la KABI; no carga módulos `.ko`. La identidad vive en `kernel-abi/src/identity.rs`: `SYSNAME=Linux`, `PRODUCT=Kavrion`, `PRODUCT_VERSION=0.1.0`, `RELEASE=0.1.0-kavrion` y `VERSION=#1 Kavrion 0.1.0`, consumidos por `uname(2)`, `/proc/version` y `/proc/sys/kernel/{ostype,osrelease,version}`. La capa de distribución (`/etc/os-release`, `/etc/issue`, MOTD, login) muestra X + Kavrion; la política vigente retira «Linux» de la marca visible y lo reserva para compatibilidad. El taint `old-kernel` de systemd por la versión `0.1.0` se acepta como benigno y no se oculta con una versión falsa.

El despacho se organiza en `repos/kernel/src/syscall/` con subdirectorios `fs/`, `fs_extra/`, `misc_extra/`, `net/`, `time/`, `xattr/` y `namespace/`, más `numbers.rs` y `mount_api.rs`. Las estructuras ABI usan `#[repr(C)]` con tests de `size_of`/`offset_of`; los punteros y longitudes de usuario se validan y copian con `copy_from_user`/`copy_to_user`; lo no implementado devuelve `-ENOSYS`, o `EINVAL`/`ENOTTY` cuando corresponde. El triage de logs `kernel: enosys NNN` clasifica cada caso entre implementar, stub correcto o benigno; números históricos son 25 (`mremap`), 81 (`fchdir`), 164, 221, 248, 251/252 (`ioprio_*`), 275 (`splice`), 303, 321, 326, 334, 437 (`openat2`), 463 y 467 (`open_tree_attr`), cuyo estado actual debe confirmarse en `numbers.rs` y en logs recientes.

| Nivel | Estado 2026-12 en Kavrion |
|---|---|
| L0–L3 | Validados en QEMU, incluido systemd 262 como PID 1 |
| L4 | Parcial: Wayland software con Hyprland/Quickshell como caso de prueba |
| L5–L6 | Fuera del MVP |

Las pruebas son de host (estructuras, parsers, permisos, syscalls puras) y de invitado, con fixtures que ejecutan la misma operación en Linux anfitrión y en Kavrion y comparan salida y `errno`, más `strace` cuando está disponible. Los smokes cubren systemd 262 hasta multi-user/login, NetworkManager, dbus-broker, udev, caja de arena, TPM/Secure Boot en QEMU/OVMF y KMA. Cada divergencia se enlaza a una prueba y cada `ENOSYS` se clasifica. Límites declarados: sin KABI ni `.ko`, `ptrace` parcial, casos como 467 documentados como benignos o no implementados, y pendiente una suite diferencial amplia con subconjuntos LTP y xfstests locales.

## Conclusiones

La compatibilidad Linux es un contrato observable y acumulativo: números, estructuras, flags, errores y efectos deben coincidir aunque la arquitectura interna difiera. La separación entre ABI de userspace, KABI e identidad de distribución permite ejecutar binarios existentes sin falsificar la marca ni asumir el modelo interno de Linux. Los niveles L0–L6, el registro de divergencias y la verificación diferencial convierten la compatibilidad en evidencia medible; los fallos de semántica en señales, `poll`, `brk`, `mremap` o AF_UNIX muestran que la interfaz amplia no basta si los detalles no se respetan. Queda comparar de forma homogénea suites LTP, xfstests y diferenciales.

---

*Serie «La frontera del núcleo»: [índice](../introduccion-y-metodo/) · anterior: [Modelos de organización y frontera de confianza — La frontera del núcleo — II](../modelos-de-kernel-y-frontera-de-confianza/) · siguiente: [Memoria, procesos e IPC — La frontera del núcleo — IV](../memoria-procesos-e-ipc/).*
