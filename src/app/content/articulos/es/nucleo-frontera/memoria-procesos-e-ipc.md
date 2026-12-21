---
title: "Memoria, procesos e IPC — La frontera del núcleo — IV"
description: "Estudio de la memoria física y virtual, page cache y writeback, procesos, señales, planificación, sincronización, IPC y namespaces en kernels; protecciones, límites y el caso de Kavrion."
keywords: ["gestión de memoria", "paginación", "page cache", "procesos e hilos", "señales", "planificación de CPU", "futex", "epoll", "AF_UNIX", "namespaces", "cgroups", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 4
categories: ["Tecnología", "Investigación", "Sistemas operativos", "Memoria"]
image: "/images/blog/nucleo-frontera-4.webp"
---

# Memoria, procesos e IPC — La frontera del núcleo — IV

## Resumen

Esta parte revisa los subsistemas que sostienen la ejecución de procesos: allocators físicos y virtuales, tablas de página, VMAs, page cache, writeback y presión de memoria; protecciones como W^X, SMEP/SMAP/UMIP, guard pages, fallos recuperables y KASLR/ASLR; creación de procesos e hilos, carga ELF, señales y `siginfo`; planificación, sincronización e IPC con sus reglas de semántica; y namespaces, cgroups y sandbox. Se comparan Ferrite, Rux, Ferrix, Zinnia, Moss y otros kernels, y se acota el caso de Kavrion con sus límites y valores observados. Datos externos: instantánea 2026-12-18; Kavrion: corte 2026-12-20.

## 1. Memoria física: allocator temprano, frames y heap

El allocator temprano reserva páginas para tablas, stacks y estructuras mínimas con bump o listas físicas, y se libera al entrar en servicio el allocator de frames. Este opera sobre páginas de 4 KiB y bloques de orden superior: el algoritmo buddy divide y fusiona bloques contiguos, con listas por orden y por zona (`DMA32` y `NORMAL` en x86_64 con memoria alta). Las páginas por CPU reducen la contención de locks; Rux combina buddy, `pagesets` por CPU y asignación por zonas, y Ferrite y Ferrix emplean buddy con heap.

Sobre los frames se construye el heap del kernel con cachés tipo slab/slub por tamaño o tipo. Las asignaciones deben ser fallibles: un fallo de memoria en una ruta del kernel propaga un error tipado, no provoca pánico. Rux añade slab con `magazine` y documenta stacks de 16 KiB con guard page; Asterinas concentra la memoria escalable en `CortenMM`. Los objetos grandes necesitan un heap controlado: los stacks de kernel de Zinnia llegaron a ≥28 KiB y hasta 128 KiB en depuración, lo que ilustra el riesgo de pilas grandes.

## 2. Memoria virtual: tablas, VMAs y page cache

Cada proceso posee un espacio de direcciones traducido por tablas de cuatro niveles en x86_64 (PML4, PDPT, PD y PT), con páginas grandes de 2 MiB o 1 GiB cuando conviene. El kernel comparte su propia mitad alta o un direct map, y cada mapeo de usuario se describe con un VMA que fija rango, permisos, respaldo y política de crecimiento. `brk`, `mmap`, `munmap`, `mprotect`, `mremap` y `madvise` modifican ese conjunto; Ferrite organiza los VMAs en un árbol B.

La memoria se asigna bajo demanda: el primer acceso provoca un page fault que instala el frame, y la copia en escritura de `fork` comparte páginas solo lectura hasta que una escritura las separa. Refcounts y pins deben ser exactos: una página mapeada, fijada para DMA o integrada en la page cache no puede reclamarse en uso. Ferrix y vibeOS unifican memoria anónima, page cache, memoria compartida y buffers DMA en un objeto `Vmo`; Rux mantiene page cache global con reverse mappings, `kswapd`, swap en PTE, huge pages, OOM y memory cgroup. Un pin incorrecto corrompe en silencio `mmap`, page cache y DMA.

## 3. Protecciones de memoria y fallos recuperables

La política base es W^X: una página no puede ser escribible y ejecutable a la vez, salvo un JIT que gestione explícitamente el cambio de permiso en memoria anónima privada. El direct map no se mapea ejecutable, el texto del kernel es solo lectura y ejecutable, y los datos son solo lectura o no ejecutables. SMEP, SMAP, UMIP y NX impiden que el kernel ejecute o lea memoria de usuario fuera de las rutinas de copia, que validan rango y desbordamiento. Las guard pages separan stacks del kernel y mappings críticos.

Un fallo en una copia desde o hacia usuario debe devolver `-EFAULT` al proceso y nunca tumbar el kernel; es la contraparte de no confiar en punteros de usuario. KASLR y ASLR solo cuentan si están activos y verificados contra el código vigente, no por documentación antigua. Ferrix documenta una VM *higher-half* con W^X y OchraOS fija KASLR y W^X como objetivos explícitos; son controles que se comprueban.

## 4. Page cache, writeback y consistencia

La page cache indexa páginas de 4 KiB por `(inodo, offset)` y sirve a lecturas, `mmap`, `tmpfs` y memoria compartida. Una LRU global con bypass de lecturas grandes descarga el streaming, y los watermarks de páginas sucias activan writeback para no agotar memoria. `tmpfs` compartido y escribible necesita writeback en `munmap`, salida del proceso o `msync`; la consistencia entre `read`, `write`, `mmap` y `fsync` es contrato de userspace.

Bajo presión, reclaim expulsa páginas limpias, escribe sucias y, si existe, recurre a swap; el OOM killer actúa cuando no hay salida. Rux incorpora kswapd, swap y OOM; Ferrite y Ferrix mantienen reclaim básico y priorizan filesystems con replay. La durabilidad depende del filesystem: Ferrite usa ext4 con replay JBD2, Ferrix btrfs con log tree y `btrfs check` tras cortes, y Rux ext4 con checksums y jbd2. Un ext4 sin journal deja metadatos potencialmente inconsistentes ante power-cut; prometer durabilidad exige journal o una política de recuperación probada.

## 5. Procesos, hilos, ELF y señales

Un proceso reúne espacio de direcciones, tabla de descriptores y credenciales; los hilos comparten total o parcialmente esos recursos según `clone`. `clone`/`clone3` aceptan `CLONE_VM`, `CLONE_FILES`, `CLONE_THREAD`, `CLONE_SIGHAND` y otras banderas, con `pidfd`; `fork`, `vfork`, `execve`, `wait4`/`waitid` (incluido `P_PIDFD`) completan el ciclo. TLS usa la base de segmento del hilo, y credenciales y prioridades pueden ser por proceso o por hilo. 
`execve` sustituye la imagen: ELF64 estático, PIE y static-PIE (`ET_DYN` con bias), dinámico con `PT_INTERP`, `auxv` completo y stack inicial alineado. Las señales estándar y de tiempo real usan `siginfo`, `SA_SIGINFO`, `SA_ONSTACK`, `SA_RESTART`, pila alternativa, `rt_sigreturn`, `rt_sigqueueinfo`/`rt_tgsigqueueinfo`, `alarm`, `setitimer` y `signalfd`. Las máscaras y pendientes son por hilo; `/proc/<pid>/status` debe publicar `SigPnd`, `ShdPnd`, `SigBlk`, `SigIgn` y `SigCgt` reales, de los que dependen systemd, journald, udev y NetworkManager. La entrega se autoriza por UID y capacidades, y una señal interrumpe una syscall bloqueante con `EINTR` o la reinicia según `SA_RESTART`.

## 6. Planificación, tiempo y sincronización

Sin preempción, un bucle en userspace bloquea la máquina. Un scheduler general combina clases: stop, deadline (EDF/CBS) para plazos, tiempo real FIFO/RR, fair tipo EEVDF o CFS e idle. Rux usa una cola global con cinco clases sin migración; Ferrite usa run queues por CPU con robo de trabajo, tickless y topología híbrida P/E; Ferrix reparte dominios Throughput, SoftRt y HardRt, con cambio en punto de quiescencia y robo solo en Throughput; Moss lleva EEVDF a UP y SMP con IPIs.

En SMP hacen falta run queues, balanceo, afinidad, migración, IPIs de reschedule y TLB shootdown; sin esas piezas, un diseño etiquetado SMP se comporta como UP bajo carga. La sincronización distingue spinlocks para secciones cortas, mutex y semáforos para rutas bloqueables, `futex` con herencia de prioridad, y RCU o seqlocks para lecturas frecuentes. Rux codifica claves de lock, timers tipados y per-CPU en tipos; Ferrite usa lockdep en ejecución; Moss impide por tipos retener un spinlock a través de `.await`; Loom y SPIN modelan primitivas.

La evaluación mide latencia de `pick`, retención del lock de runqueue, cambio de contexto, latencia de despertar y `cyclictest` p99 con 1, 4, 8 o 24 CPUs. Como referencia medida, Rux publica `pick` de 89–98 ns, retención de lock de 241–273 ns y cambio de contexto de 1,23 µs; las cifras ajenas sirven para diseñar la medición propia. El tiempo se apoya en TSC calibrado, HPET o LAPIC, con timers por deadline y `nanosleep` real.

## 7. IPC y mecanismos de espera

| Mecanismo | Semántica clave | Errores frecuentes |
|---|---|---|
| Pipes y FIFOs | `pipe2`, `O_NONBLOCK`, `O_RDWR`; EOF, `EPIPE` | No despertar al cerrar el otro extremo; olvidar `O_RDWR` de `dm-event` |
| `futex` | Espera y despertar, PI, robust list | Pérdida de wakeup o spurious wake mal tratados; base de glibc y compositores |
| `eventfd`, `timerfd`, `signalfd` | Contador, plazo y máscara integrados con `poll`/`epoll` | Necesarios para libwayland, GLib, systemd y Qt |
| `epoll`/`poll` | Nivel y edge (`EPOLLET`, `EPOLLONESHOT`) | Despertar de más por actividad ajena; no despertar con señal o cierre |
| `memfd_create` | Memoria anónima compartida con sealing | Sealing superficial; usado por `wl_shm` y D-Bus |
| AF_UNIX | Stream, datagram, seqpacket, sockets abstractos | `SCM_RIGHTS` debe compartir el objeto real, no duplicar el número |
| Netlink | `ROUTE`, `GENERIC`, uevent; ACK y dumps | `nlmsg_pid` y padding incorrectos rompen iproute2 |

Las completions de operaciones bloqueantes deben asociarse al recurso lógico —el líder del grupo de hilos— y no al hilo que llamó; de esa invariante dependen `poll`, `epoll` y los deadlines. En AF_UNIX, `SO_PASSCRED`, `SO_PEERCRED` y `SO_PASSPIDFD` son críticos para D-Bus y systemd, y `SIOCOUTQ` no puede devolver `ENOTTY`. Los descriptores duplicados comparten el objeto subyacente; `SCM_RIGHTS` transfiere una referencia a ese objeto, así que cerrar el emisor no invalida el descriptor recibido.

## 8. Namespaces, cgroups y sandbox

Los namespaces aíslan vistas del sistema: montaje, UTS, PID, red, IPC, usuario, cgroup y tiempo, visibles en `/proc/<pid>/ns/*` y manipulables con `unshare`/`setns`. El namespace de montaje gestiona propagación; el de PID convierte a su init en reaper; el de red aporta interfaces y veth; el de usuario mapea UID y GID. cgroup2 unifica la jerarquía en controladores de CPU, memoria, PIDs y E/S, con archivos de control y delegación. Un cambio en `procs`, `threads` o `freeze` emite `IN_MODIFY` sintético, y `rmdir` produce `DELETE_SELF`/`IGNORED`.

El sandbox combina seccomp BPF, capacidades y `securebits`, file capabilities, permisos VFS (`noexec`, `nodev`, `nosymfollow`), `openat2` con `RESOLVE_*`, chroot y aislamiento de dispositivos por IOMMU. La lección de Ferrix es diseñar los namespaces desde el inicio; añadir tablas globales sin ese plan obliga a rastrearlas después. Rux integra memory cgroup y DragonOS cubre namespaces, netns y veth, mientras Asterinas valida overlay y virtio-fs con xfstests.

## 9. Caso de estudio: Kavrion, límites y valores observados

Kavrion documenta límites explícitos por proceso y objeto, revisados contra el código vigente porque la documentación antigua difiere:

| Parámetro | Valor actual o documentado |
|---|---|
| Región alta de usuario | 1 GiB en el código actual (documentación antigua: 256 MiB) |
| `MAX_VMAS` | 1024 (documentación antigua: 256) |
| Procesos y descriptores | 2048 procesos; 4096 descriptores por proceso |
| Longitud de ruta | 4 KiB |
| Heap UEFI | 512 MiB en la evolución reciente (diseño inicial: arena fija de 64 MiB) |
| Page cache global | 4096 páginas = 16 MiB por defecto; bypass de lecturas ≥128 KiB |
| Cachés ext4 | `dir_cache` LRU de 16.384 entradas; read-ahead de 8 bloques/32 KiB; block cache de 2 MiB |

La memoria física usa buddy con órdenes 0..10 (4 KiB..4 MiB), zonas `DMA32`/`NORMAL` y heap slab/slub-like con asignaciones fallibles; la virtual, tablas de cuatro niveles con huge pages de 2 MiB/1 GiB, VMAs con permisos, COW y demand paging. La page cache global usa LRU con `BTreeSet<(last_used, Key)>` de coste `O(log n)`; `tmpfs` sostiene `MAP_SHARED|PROT_WRITE` con pins, PTEs compartidas y writeback en `munmap`, salida o `msync`. El `brk` shrink libera páginas completamente libres, corrección necesaria tras un caso de corrupción de heap en PID 1, y `mremap` cubre la dependencia de Mesa y LLVM. Protecciones: W^X, direct map no ejecutable, SMEP/SMAP/UMIP/NX, guard pages y fallos recuperables; KASLR/ASLR, a comprobar contra el código. Reclaim y OOM son básicos; swap y políticas avanzadas quedan fuera del MVP.

El foco histórico del scheduler es UP (`-smp 1`) con planificación fair preemptiva; la base admite SMP y APs, pero el scheduler multi-CPU maduro, IPIs, TLB shootdown y RCU siguen como deuda. TSC se calibra contra PIT y es legible con interrupciones deshabilitadas, con calibración LAPIC y timers POSIX y `nanosleep` reales. Como referencia, `getpid` se midió en ~0,66 µs en QEMU frente a un objetivo de <1 µs, y `cyclictest` p99 <1 ms en QEMU es objetivo de diseño. Las operaciones pendientes de consola, `poll`/`epoll` y deadlines se indexan por el slot del líder del grupo (`resource_slot_for`): asociarlas al hilo llamante provocaba crashes de GLib y NetworkManager y falsos `POLLNVAL`. Cambios en `process/pending/{complete,deadline}.rs` exigen tests de regresión. `PipeDual` cubre `O_RDWR` para `dm-event`; `signalfd`, `eventfd`, `timerfd`, `epoll`, `memfd` y AF_UNIX sostienen la pila de sesión.

En namespaces, montaje y UTS son reales y visibles en `/proc/<pid>/ns/{mnt,uts}`; el resto devuelve `EINVAL`/`ENOSYS` honesto hasta que exista necesidad real. cgroup2 reside en `kernel-fs/src/cgroup2`, con archivos, `cgroup.events` (`IN_MODIFY` sintético, `DELETE_SELF`/`IGNORED`) y contabilidad de CPU. El sandbox usa seccomp BPF, file capabilities, ambient, securebits, permisos VFS y `openat2`; PID, usuario, red e IPC, `ptrace` y el aislamiento fuerte quedan fuera del mínimo. ext4 sin journal deja un riesgo de power-cut que debe probarse antes de prometer durabilidad.

## Conclusiones

Memoria, procesos e IPC dependen de invariantes: pins y refcounts exactos, page cache coherente con `mmap` y writeback, señales con estado real, planificación preemptiva con run queues e IPIs, y esperas asociadas al recurso. Las protecciones solo cuentan si se verifican, y la consistencia depende del journaling y de pruebas de corte. La comparación muestra soluciones distintas —cola global frente a run queues, dominios temporales, `Vmo` unificado, async— y ninguna sustituye la medición de latencias y el estrés con varias CPUs. En Kavrion, el foco UP, los namespaces parciales y la ausencia de journal o swap dejan deuda explícita en concurrencia, escalado y durabilidad.

---

*Serie «La frontera del núcleo»: [índice](../introduccion-y-metodo/) · anterior: [ABI, syscalls y compatibilidad — La frontera del núcleo — III](../abi-syscalls-y-compatibilidad/) · siguiente: [Seguridad y aislamiento — La frontera del núcleo — V](../seguridad-y-aislamiento/).*
