---
title: "Modelos de organización y frontera de confianza — La frontera del núcleo — II"
description: "Estudio comparado de modelos de kernel —monolítico, microkernel, framekernel, unikernel, híbrido y userspace—, del núcleo de confianza, handles con derechos, modelo de objetos y trade-offs."
keywords: ["diseño de kernels", "framekernel", "microkernel", "núcleo de confianza", "presupuesto de unsafe", "handles y derechos", "modelo de objetos", "ABI de userspace", "Kavrion", "Asterinas", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 2
categories: ["Tecnología", "Investigación", "Sistemas operativos", "Diseño de kernels"]
image: "/images/blog/nucleo-frontera-2.webp"
---

# Modelos de organización y frontera de confianza — La frontera del núcleo — II

## Resumen

Esta parte compara los modelos de organización —monolítico, microkernel, framekernel, unikernel, híbrido/multi-ABI y userspace kernel— y la frontera de confianza que fija cada uno. Se detallan el framekernel y sus condiciones, la separación entre ABI de userspace y KABI, el TCB y el presupuesto de `unsafe`, los handles con derechos, el modelo de objetos y los trade-offs entre rendimiento, aislamiento y verificabilidad. Datos externos: instantánea 2026-12-18; Kavrion: corte 2026-12-20.

## 1. Modelos de organización

Los modelos describen dónde viven los servicios y dónde recae el privilegio; no son tipos puros, pero ordenan las preguntas sobre aislamiento, rendimiento y TCB.

| Modelo | Organización | Ventajas | Costes | Ejemplos |
|---|---|---|---|---|
| Monolítico | Servicios y drivers con espacio y privilegios compartidos | Llamadas directas, rendimiento, arranque simple | TCB grande; un driver defectuoso afecta a todo | Linux, BSD, Ferrite, Rux |
| Microkernel | Solo IPC, planificación y memoria en kernel; drivers y FS en userspace | Aislamiento y reinicio de servicios | Coste de IPC, cambios de contexto, protocolos | seL4, Redox, QNX |
| Framekernel | Un espacio de direcciones; un marco (TCB) encapsula el `unsafe`; servicios en Rust seguro | Rendimiento cercano al monolítico, TCB pequeño, APIs seguras | Disciplina de APIs y dependencias; riesgo de TCB creciente | Asterinas, Kavrion |
| Unikernel | Kernel y aplicación en una imagen única | Tamaño y superficie mínimos | No ejecuta userspace general ni escritorios | MirageOS, apps especializadas |
| Híbrido / multi-ABI | Núcleo común con personalidades para varias ABI | Reutiliza objetos entre ABI | Traducción y pruebas multiplicadas | Scarlet, Windows NT, capas de compatibilidad |
| Userspace kernel | La capa de compatibilidad corre sobre otro kernel | Aislamiento y portabilidad | Dependencia del anfitrión; rendimiento y hardware limitados | gVisor, WSL1, FTL |

En la comparativa, Ferrite y Rux son monolíticos en Rust; Ferrix traslada drivers a ring 3 con IOMMU; Asterinas y Kavrion son framekernel; Zinnia es modular con drivers ELF; Scarlet es multi-ABI con objetos comunes; justOS es monolítico con FS y GUI propios; Redox es microkernel; FTL separa la capa Linux en userspace. La familia no determina por sí sola aislamiento ni verificabilidad.

## 2. Framekernel: marco mínimo y servicios seguros

El framekernel busca el equilibrio entre monolítico y microkernel: un único espacio de direcciones evita el coste de IPC en rutas calientes —syscalls, fallos de página, red, VFS— y un marco concentra las operaciones intrínsecamente inseguras que forman el TCB: tablas de página, entrada y salida de CPU, cambio de contexto, interrupciones, MMIO, DMA, sincronización de bajo nivel y copia desde y hacia usuario. Los servicios (VFS, drivers, red, planificación) usan Rust seguro sobre las APIs del marco.

Depende de cuatro condiciones: solidez (las APIs seguras no deben permitir comportamiento indefinido desde código seguro), expresividad (deben bastar para drivers y servicios reales sin escapar del marco), minimalismo (nada en el TCB si puede vivir fuera) y eficiencia (sin copias o indirecciones innecesarias). El riesgo principal es el crecimiento del TCB por comodidad o filtración de tipos internos; se controla con listas de permitidos, `#![forbid(unsafe_code)]`, contratos `// SAFETY:` y verificación formal. Si un servicio necesita un puntero crudo o `unsafe`, el marco no es expresivo o el servicio está mal ubicado.

Asterinas es la referencia pública: su marco OSTD concentra el `unsafe` y ronda el 14 % del código (artículo ATC'25 recogido en la instantánea), con servicios y drivers en Rust seguro, más de 240 syscalls, cuatro arquitecturas, 250k+ líneas y herramientas OSDK/ktest.

## 3. ABI de userspace, KABI y estrategias de compatibilidad

La ABI de userspace es el contrato para ejecutar binarios: números de syscall, convención de llamada, estructuras, `errno`, flags, ioctls, `/proc`, `/sys`, netlink, ELF, señales y futex. El KABI interno de Linux —estructuras, símbolos exportados y módulos `.ko`— es inestable y no debe emularse. Un kernel puede reimplementar esa ABI sin código de Linux y se comprueba ejecutando programas reales: glibc, systemd, NetworkManager, Mesa y compositores.

| Estrategia | Mecanismo | Ejemplos | Riesgo |
|---|---|---|---|
| Reimplementación directa de syscalls | Interfaz Linux nativa sobre objetos propios | Kavrion, Ferrite, Rux, Asterinas | Superficie amplia; semántica con matices |
| Traducción a objetos nativos | Cada syscall Linux se traduce a primitivas propias | justOS, Scarlet | Doble modelo mental; flags y errores |
| Capa de personalidad | Módulo ABI separado del núcleo | Scarlet (`abi-*`) | Más pruebas por ABI; límites entre capas |
| ABI como especificación generada | Tablas derivadas de headers o fuentes Linux y pruebas diferenciales | rukernel (diseño) | Dependencia de la fuente; verificación incompleta |
| Libc propia y portes | Userland propio | Ferrix (`ferrousli`), Redox (`relibc`) | No ejecuta binarios existentes sin más trabajo |

La política de errores forma parte del contrato: `-ENOSYS` para lo no implementado, nunca un éxito falso; un stub correcto tiene semántica suficiente y comprobada, y una aproximación peligrosa devuelve valores plausibles sin comportamiento real. Cada divergencia deliberada respecto a Linux se registra con motivo, impacto, pruebas afectadas y fecha. No se falsifica `uname` ni la versión para calmar comprobaciones de userspace; si una exige una versión, se documenta la excepción. Cargar `.ko` o DKMS mediante un LinuxKPI es el antipatrón del KABI «para luego». El multi-ABI no implica KABI: Scarlet comparte objetos entre ABI nativa, Linux parcial, Android y xv6 con capas de personalidad.

## 4. Núcleo de confianza y presupuesto de unsafe

El TCB debe incluir solo lo indispensable para la seguridad: tablas de página y TLB; cambio de contexto y entrada y salida de interrupciones; sincronización de bajo nivel (spinlocks, atómicos, barreras); MMIO y DMA; copia desde y hacia usuario con validación; carga de módulos y verificación de firmas; arranque temprano y paso a `init`. VFS, red, drivers de protocolo, política de planificación, syscalls y seguridad de alto nivel pueden y deben quedar fuera. El framekernel hace operativo ese reparto.

El presupuesto de `unsafe` se demuestra con mecanismos: `#![forbid(unsafe_code)]` fuera de una lista auditada, compuertas de máquina que fallan si aparece `unsafe` en otro sitio, medición de líneas `unsafe` sobre el total y contratos `// SAFETY:`. La disciplina cultural necesita compuertas mecánicas para no erosionarse. Rux declara 4.427 líneas `unsafe` de 382.803 (1,16 %), en 21 archivos auditados, 412 archivos con `#![forbid(unsafe_code)]`, 164 pruebas Kani, modelos Loom/SPIN, Miri nocturno y 38 divergencias registradas. Ferrix asigna anillos y roles a los archivos, prohíbe `#[path]` y `#[cfg(target_arch)]` fuera de `arch/`, limita MMIO con allowlist y mueve lógica pura a `src/lib/` para fuzz, Miri y Loom. Ferrite combina nueve suites (ABI diferencial, audio, red, ext4/JBD2, USB, CUDA, lockdep SMP, parsers, Loom/Kani) en ~60k líneas de kernel `#![no_std]` x86_64, loader UEFI y vDSO. Asterinas sitúa ~14 % del código en OSTD; vibeOS mantiene 739 KiB de kernel y 10,8 MiB de imagen sin crates de terceros.

La verificación formal se prioriza donde un fallo es catastrófico y difícil de reproducir: futex, mutex con herencia de prioridad, tablas de página, temporizadores y allocadores, no el kernel entero. La evidencia cubre también el comportamiento observable: ABI diferencial, suites en invitado, controles negativos y soak. Zinnia advierte que menos `unsafe` no equivale a seguridad: sincronización, scheduler, memoria virtual y DMA siguen siendo delicados; su paso a C23 (2026-10-21) documentó además la fricción de Cargo y rustc con módulos compartidos y targets personalizados.

## 5. Handles, derechos y modelo de objetos

El modelo de objetos tipo handle con derechos sustituye punteros globales por referencias acotadas y comprobables. Cada objeto se referencia mediante un handle validado en una tabla por proceso; cada operación verifica derechos en el uso; `fork` y `exec` definen qué se comparte y qué se cierra; los derechos se delegan, no escalan.

| Objeto | Contenido | Derechos típicos |
|---|---|---|
| `Process` | Espacio de direcciones, handles, credenciales | `SIGNAL`, `WAIT`, `VM`, `SPAWN` |
| `Thread` | Contexto, stack, TLS | `SIGNAL`, `JOIN` |
| `VmObject` | Páginas, flags de mapeo | `READ`, `WRITE`, `EXEC`, `MAP` |
| `Channel` | Cola de mensajes y handles | `SEND`, `RECV`, `CLOSE` |
| `File` | Inodo, offset, flags | `READ`, `WRITE`, `SEEK`, `IOCTL` |
| `Socket` | Protocolo, colas | `CONNECT`, `BIND`, `SEND`, `RECV` |
| `Device` | Bus, recursos, IRQ | `MMIO`, `DMA`, `IRQ` |
| `Secret` | Clave o almacén | `USE`, `ROTATE` |

Ferrix define nueve objetos nativos (`Vmo`, `AddressSpace`, `Channel`, `Port`, `Interrupt`, `IoMapping`, `Task`, `Process`, `Job`) para drivers en ring 3: `devmgr` lanza el driver en un proceso con `IoMapping` por BAR, `Interrupt` enlazada a `Port`, `Vmo` para DMA con dominio IOMMU y `Channel` al kernel; el camino de datos usa anillos de descriptores en un `Vmo` compartido y una puerta de campana, y un `Job` permite matar y reiniciar un driver colgado. IOMMU no es opcional en ese modelo. Scarlet usa handles con derechos y objetos comunes entre personalidades; vibeOS, handles con derechos y compositor propio; Ferrite y Rux, descriptores POSIX; Zinnia, fds POSIX con módulos ELF; justOS, fds propios.

En la frontera ABI, Ferrite, Scarlet y Rux tipan la UAPI: estructuras con tipos fuertes en lugar de `usize` mágicos, `#[repr(C)]` con tests de tamaño, offset y alineación, una única conversión de `errno` interno a `-errno`, y frontera C limpia para módulos sin tipos Rust, `Result`, traits ni allocators internos. Repartir números y layouts por el código produce divergencias silenciosas con glibc o systemd.

## 6. Trade-offs entre rendimiento, aislamiento y verificabilidad

Cada modelo asigna costes distintos. El monolítico obtiene rendimiento por llamadas directas y arranque simple, con TCB grande y efecto de un driver defectuoso sobre todo el kernel. El microkernel gana aislamiento y reinicio de servicios a cambio de IPC, cambios de contexto y protocolos; sin presupuesto de IPC, el rendimiento se degrada. El framekernel busca rendimiento cercano al monolítico con TCB acotado, sujeto a solidez y expresividad del marco y a que el TCB no crezca. El unikernel reduce la superficie al precio de no ejecutar userspace general. El híbrido multi-ABI reutiliza objetos y aísla personalidades, pero multiplica traducción y pruebas. El userspace kernel ofrece aislamiento y portabilidad, con dependencia del anfitrión y límites de rendimiento y hardware; FTL, WSL1 y Trames no son kernels bare-metal.

Los drivers concentran el trade-off. Ferrite y Rux los integran en kernel; Ferrix los aísla en ring 3 con IOMMU y exige ABI, ciclo de vida y políticas de reinicio; Asterinas usa un modelo de dispositivo tipado (`Driver<B>`, `ClassDevice<C>`, `Attr<D>`); Zinnia carga módulos ELF compartidos y paga esa flexibilidad en herramientas y stacks grandes. La verificación es otra dimensión: Rux combina monolítico con verificación formal, y un TCB pequeño no exime de pruebas semánticas de ABI, concurrencia ni rendimiento.

## 7. Caso de estudio: Kavrion y X

Kavrion, con la distribución X, adopta un framekernel adaptado (corte 2026-12-20). Sitúa el TCB en `kernel-core` y `arch/x86_64`: MMU y paginación, IRQ, DMA, contexto, sincronización de bajo nivel, MMIO, primitivas de CPU, timers, cargador KMA y copias de usuario (`user_space`). Es el único lugar con `unsafe`, con bloques `// SAFETY:` y APIs seguras alrededor. Syscalls, procesos, VFS y filesystems, red, drivers, DRM, planificación y seguridad usan Rust seguro; `libs/*` (`ext4-ro`, `free-list-alloc`) son librerías puras con tests de host; KMA es una ABI de módulos propia.

Las reglas duras buscan impedir la erosión del marco: Rust 2024, toolchain fijada en 1.100.0, `no_std` + `alloc`, cero crates externos en el kernel salvo el stub UEFI con `uefi = "=0.42.0"` vendorizado, prohibición de `unwrap()`, `expect()` y macros `todo!()`/`unimplemented!()` fuera de tests, errores tipados (`Result`, `NotSupported`), límites de 600 líneas por archivo (blando) y 800 (duro), y `unsafe` solo en el TCB con deuda acotada en loader, copias e init de `kernel/src`. Se prohíbe lógica de un compositor concreto (Hyprland, wlroots) en kernel o imagen base.

El workspace tiene 14 miembros y un DAG verificado con `cargo metadata`: solo `kernel` compone servicios; `kernel-abi` y `kernel-boot` no dependen de nada; `kernel-core` depende de ambos; `kernel-fs`, `kernel-net` y `kernel-drivers` de abi y core; `kernel-gfx` y `kernel-libs` no dependen de nada; `kernel-user` de abi; ninguna librería depende del kernel ni de hardware.

El modelo de objetos distingue ocho tipos con derechos (`Process`, `Thread`, `VmObject`, `Channel`, `File`, `Socket`, `Device`, `Secret`), pero la ABI Linux usa descriptores POSIX y tablas por proceso; el diseño guía KMA, memoria compartida y un eventual aislamiento de drivers. Fronteras: copias de usuario con `EFAULT` y fallos recuperables; IOMMU/VT-d por BDF y validación de descriptores, con aislamiento DMA estricto en evolución; parsers acotados; ACPI y checksums; KMA con firma Ed25519, versión y símbolos limitados. Límites: drivers en kernel con KMA, ring 3 a largo plazo, foco histórico UP y SMP en evolución, y solo namespaces de montaje y UTS (el resto, `EINVAL` o `ENOSYS`).

Kavrion combina TCB separado, ABI Linux amplia y smoke Wayland genérico; Asterinas tiene DRM y modelo de dispositivo más maduros pero Wayland abierto (issue #4070; dma-buf/PRIME PR #4518). Rux y Ferrite tienen presupuestos y suites más desarrollados; Ferrix aísla drivers en ring 3 y Zinnia ejecuta Wayland y X11 en hardware real.

## Conclusiones

El modelo fija dónde se concentra el privilegio y con él el TCB y el coste de comunicación. El framekernel equilibra un espacio de direcciones, un marco con `unsafe` acotado y servicios seguros, condicionado a la solidez y expresividad de sus APIs, al minimalismo y a compuertas contra el crecimiento del TCB. ABI de userspace y KABI son problemas distintos; la compatibilidad Linux y el multi-ABI no exigen cargar módulos de Linux. Los handles con derechos, la UAPI tipada y el registro de divergencias reducen clases de errores, pero no sustituyen la verificación de semántica, concurrencia y rendimiento. La evidencia comparada muestra que ningún modelo elimina los fallos por sí solo; las decisiones se validan con mediciones.

---

*Serie «La frontera del núcleo»: [índice](../introduccion-y-metodo/) · anterior: [Diseño de kernels: marco de análisis y método — La frontera del núcleo — I](../introduccion-y-metodo/) · siguiente: [ABI, syscalls y compatibilidad — La frontera del núcleo — III](../abi-syscalls-y-compatibilidad/).*
