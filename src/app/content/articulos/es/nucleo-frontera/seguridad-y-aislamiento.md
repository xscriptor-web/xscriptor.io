---
title: "Seguridad y aislamiento — La frontera del núcleo — V"
description: "Revisión del modelo de amenazas y las fronteras de confianza en kernels: TCB y presupuesto de unsafe, protecciones de memoria, control de acceso, IOMMU, verificación y caso Kavrion."
keywords: ["seguridad de kernels", "modelo de amenazas", "núcleo de confianza", "framekernel", "unsafe en Rust", "W^X", "SMEP SMAP UMIP", "seccomp BPF", "capabilities", "IOMMU", "Secure Boot TPM2", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 5
categories: ["Tecnología", "Investigación", "Sistemas operativos", "Seguridad"]
image: "/images/blog/nucleo-frontera-5.webp"
---

# Seguridad y aislamiento — La frontera del núcleo — V

## Resumen

Esta parte revisa la seguridad de un kernel como problema de fronteras: userspace → kernel, kernel → hardware, red → kernel, firmware, cadena de compilación y módulos. Se examinan el núcleo de confianza y el presupuesto de `unsafe` (monolítico, microkernel, *framekernel*), las protecciones de memoria, el control de acceso con capacidades, seccomp BPF y namespaces, el aislamiento con IOMMU, Secure Boot y TPM2, y la verificación con Kani, Loom, SPIN, Miri, CBMC y fuzzing. Se comparan Ferrix, Asterinas, Ferrite, Rux, Scarlet y otros proyectos (instantánea 2026-12-18), con un caso de estudio acotado sobre Kavrion (corte 2026-12-20).

## 1. Modelo de amenazas y fronteras de confianza

La seguridad se evalúa por las fronteras reconocidas y los controles aplicados en cada una. La principal es userspace → kernel: punteros, longitudes, descriptores, estructuras ABI y datos de red o dispositivos llegan de contextos no confiables. Se suman cinco fronteras que suelen quedar fuera del análisis: kernel → hardware por DMA, red → kernel en parsers, firmware → kernel, build → artefacto y módulos → kernel.

| Frontera | Confianza | Control mínimo |
|---|---|---|
| userspace → kernel | no confiable | validar punteros/longitudes, copias seguras, `EFAULT`, fault recovery |
| kernel → hardware (DMA) | no confiable | IOMMU, validar descriptores, allowlist de registros |
| red → kernel | no confiable | parsers acotados, longitudes y offsets validados, fuzzing |
| firmware → kernel | semi-confiable | validar ACPI, tablas, rangos y checksums |
| build → artefacto | confiable si está firmado | toolchain fijada, vendor, SBOM, firmas, reproducibilidad |
| módulos → kernel | confianza limitada | ABI propia versionada, firmas, mínimo privilegio, símbolos reducidos |

La frontera userspace → kernel la forman cientos de syscalls, ioctls, `/proc`, `/sys`, netlink y sockets, cada uno un parser de datos no confiables. Sin IOMMU un dispositivo defectuoso escribe memoria arbitraria; el firmware es semi-confiable (mapa de memoria, ACPI, RSDP) y se valida; la cadena de compilación solo confía con toolchain fijada y artefactos firmados; los módulos exigen ABI versionada, firma y símbolos reducidos.

## 2. Núcleo de confianza y presupuesto de `unsafe`

El núcleo de confianza (TCB) es el código cuya falla compromete todo el sistema: tablas de página y TLB, cambio de contexto, interrupciones, sincronización de bajo nivel, MMIO y DMA, copia validada desde y hacia usuario, carga y firma de módulos, y arranque temprano hasta `init`. Todo lo demás —VFS, red, drivers de protocolo, planificación, syscalls y seguridad de alto nivel— puede quedar fuera.

El monolítico (Linux, BSD, Ferrite, Rux) comparte espacio y privilegios, logra llamadas directas y paga con un TCB grande. El microkernel (seL4, Redox, QNX) deja solo IPC, planificación y memoria en el kernel, con drivers y filesystems en procesos aislados y más cambios de contexto. El *framekernel* (Asterinas, Kavrion) mantiene un único espacio de direcciones, concentra el `unsafe` en un marco con APIs seguras y escribe los servicios en Rust seguro; exige un marco sólido (sin *undefined behavior* desde código seguro), expresivo, minimalista y eficiente, y falla cuando un servicio necesita un puntero crudo o `unsafe`.

| Proyecto | TCB y presupuesto de `unsafe` | Control |
|---|---|---|
| Ferrix | anillos y roles; allowlist MMIO | capas de crates, `Driver`/`Resources`, `register_map!` |
| Ferrite | sin división formal | lockdep; suites ABI, parsers, Loom/Kani |
| Rux | 21 archivos; 1,16 % de líneas `unsafe` | `forbid(unsafe_code)` en 412 archivos y compuerta de máquina |
| Zinnia | `unsafe` mínimo con módulos compartidos | aviso sobre concurrencia, VM, DMA y vtables |
| Asterinas | OSTD, ~14 % del código (ATC'25) | APIs seguras, `uaccess`, OSDK, xfstests |
| Kavrion | `unsafe` solo en `kernel-core` y `arch/x86_64` | DAG, `// SAFETY:`, límites 600/800 |

La auditoría combina reglas culturales (`forbid(unsafe_code)`, listas de archivos, `// SAFETY:`) y compuertas mecánicas que fallan si aparece `unsafe` fuera de la lista. Ferrix prohíbe `#[path]` y `#[cfg(target_arch)]` fuera de `arch/` y limita MMIO con presupuesto por archivo. Zinnia advierte que menos `unsafe` no equivale a más seguridad (sincronización, memoria y DMA siguen delicados) y documentó fricciones con `dyn Trait`/vtables para VFS/DRM. La ABI segura se apoya en `copy_from_user`/`copy_to_user` con validación de rango, desbordamiento y recuperación, envuelta en APIs tipadas.

## 3. Protecciones de memoria y recuperación de fallos

W^X rige en kernel y userspace: una página no es escribible y ejecutable a la vez, salvo un JIT que cambie el permiso en memoria anónima privada (`libffi`, `ctypes`). El direct map no es ejecutable; el texto del kernel es RO/X y los datos RO/NX. SMEP, SMAP, UMIP y NX impiden que el kernel ejecute o lea memoria de usuario fuera de las rutinas de copia, y las guard pages separan stacks y mappings críticos.

Un fallo en una copia devuelve `-EFAULT` y nunca tumba el kernel. Las asignaciones en rutas del kernel son fallibles; refcounts y pins de page cache, `mmap` compartido y DMA deben ser exactos; los límites por proceso y objeto evitan el agotamiento global. KASLR y ASLR solo cuentan si están activos y verificados en el código vigente. Ferrix documenta VM *higher-half* con W^X, Rux stacks de 16 KiB con guard page y OchraOS KASLR/W^X como objetivos. KPTI y Spectre/Meltdown quedan fuera del MVP de Kavrion y se declaran límite.

## 4. Control de acceso: credenciales, capacidades y sandbox

El modelo clásico asigna credenciales (UID, GID, grupos suplementarios) y capacidades que dividen el privilegio de root. Los permisos se comprueban en el punto de uso: lectura, escritura y ejecución, propietario/grupo/otros, `setuid`/`setgid`, *sticky bit* y capacidades. Las *file capabilities* viven en `security.capability`; el conjunto ambiental las conserva tras `exec` de archivos no privilegiados y los *securebits* controlan transiciones. Señales, `reboot`, `chroot` y `setpriority` se autorizan por UID o capacidad.

seccomp BPF examina número de syscall y argumentos, con modo letal; los flags `ro`, `nosuid`, `nodev`, `noexec` y `nosymfollow` restringen un árbol; `openat2` con `RESOLVE_*` y `O_NOFOLLOW` limitan escapes; los namespaces aíslan montaje, UTS, PID, usuario, red e IPC; cgroup2 limita y contabiliza; los LSM aportan política obligatoria. Una bandera ignorada no aísla nada.

DragonOS reúne funciones de nube (namespaces, cgroup2, seccomp, eBPF, kprobes, netns/veth/bridges, nftables, vsock, FUSE) sin DRM/Wayland: amplitud no equivale a escritorio ni a aislamiento verificado. Ferrix diseñó los namespaces desde el inicio, frente al coste de añadirlos sobre tablas globales. Los handles con derechos (vibeOS, Scarlet, Ferrix con nueve objetos) validan un índice en tabla y comprueban derechos en cada uso. Scarlet traduce Wayland en un proceso no privilegiado (`wayland-bridge`) y FTL sitúa la compatibilidad Linux en userspace.

## 5. Aislamiento de hardware: IOMMU, DMA, arranque y módulos

La IOMMU (VT-d, SMMUv3) traduce direcciones DMA y confina cada dispositivo a su rango; sin ella, un driver o periférico defectuoso corrompe memoria. Se validan descriptores y longitudes, los registros pasan por listas de permitidos y no se confía en el DMA. El kernel valida ACPI, rangos, checksums y su contrato `BootInfo` (magic y versión), sin confiar en el cargador ni ejecutar datos. Secure Boot y TPM2 añaden firmas, PCR y recuperación; OVMF con Secure Boot no es una cadena de producción. La frontera build → artefacto exige toolchain fijada, vendor, SBOM, firmas y reproducibilidad.

| Modelo | Ejemplos | Aislamiento | Coste |
|---|---|---|---|
| drivers en kernel | Linux, Ferrite, Rux; Asterinas con `Driver<B>`/`ClassDevice<C>`/`Attr<D>` | confianza total en el driver; TCB grande | rendimiento y simplicidad |
| drivers en userspace + IOMMU | Ferrix (ring 3 con `Job`), qunix en diseño, Redox | caída y reinicio aislados; IOMMU obligatoria | anillos o IPC, ciclo de vida, ABI de drivers |
| módulos con ABI propia | Kavrion KMA, librerías ELF de Zinnia | confianza limitada y firmada; no aísla memoria | versión, firma, compatibilidad |
| módulos Linux (`.ko`) | fuera del MVP de Kavrion | hereda el TCB de Linux | KABI completa y enorme alcance |

Ferrix lleva los drivers a *ring 3*: `devmgr` lanza cada uno como proceso con `IoMapping` por BAR, `Interrupt` ligada a un `Port`, `Vmo` para DMA con dominio IOMMU y `Channel` al kernel; el camino de datos usa anillos compartidos y puerta de campana, y los `Job` permiten matar y reiniciar un driver colgado. Asterinas reduce errores de clase con su modelo de dispositivo tipado (bus, dispositivo, clase y atributo sysfs sin *downcasts*). Ferrite aplica políticas conservadoras de *bring-up*: blocklist PCI, NVMe en solo lectura hasta verificar ambas copias GPT, allowlist de comandos administrativos y apagado ordenado ante pánico. La regla en módulos es ABI propia, versionada, firmada y separada de la ABI Linux; cargar `.ko` o DKMS es otro proyecto.

## 6. Verificación, fuzzing y evidencia

La verificación prioriza lo pequeño y peligroso: futex, tablas de página, temporizadores, allocadores y refcounts. Kani y CBMC comprueban funciones `unsafe` y refcounts; Loom y SPIN modelan protocolos de concurrencia; Miri detecta *undefined behavior* en código puro; lockdep y comprobaciones de depuración vigilan la sincronización; el fuzzing cubre parsers de ELF, cpio, ext4, red y ACPI. Ninguno demuestra el kernel completo.

La evidencia se organiza por afirmación: un «verde» sin comando, perfil, aceleración (KVM o TCG), CPUs, RAM, timeout y log no es evidencia, y un test que no puede fallar no prueba nada, de ahí los controles negativos. Ferrite combina nueve suites (ABI, audio, red, ext4/JBD2, USB, CUDA, lockdep SMP, parsers y Loom/Kani), comparación diferencial contra Linux y soak de escritorio. Rux suma 164 pruebas Kani, 1.190 tests de host, 8 escenarios Loom, 4 modelos SPIN, Miri nocturno, LTP 1.139/1.869, 2.706 casos y 38 divergencias registradas. Ferrix usa compuertas de arranque con controles negativos, fuzzing y Miri; Asterinas dispone de OSDK, `ktest` y xfstests.

## 7. Caso de estudio: Kavrion y X

Kavrion adopta un *framekernel* adaptado: un solo espacio de direcciones, `kernel-core` y `arch/x86_64` como TCB, `unsafe` solo allí con `// SAFETY:` y APIs seguras, y deuda acotada en `loader`, copias e `init` de `kernel/src`. El workspace tiene 14 miembros con DAG sin ciclos; Rust 2024 con toolchain 1.100.0, sin crates externos salvo `uefi = "=0.42.0"` vendorizado, sin `unwrap`/`expect`/`todo!`/`unimplemented!` fuera de tests y límites de 600/800 líneas.

| Área | Implementado | Deuda o límite |
|---|---|---|
| Memoria | W^X, direct map NX, SMEP/SMAP/UMIP/NX, guard pages, fallo de usuario → `-EFAULT` | KASLR, *higher-half* y endurecimiento del TCB a verificar |
| Acceso | caps v3, ambient, securebits, file caps, seccomp BPF (incl. letal), permisos VFS, `openat2` | ACL/xattr completos para udev/logind/journald; stats cgroup, `SO_PRIORITY`, `RUSAGE_CHILDREN` en pulido |
| Aislamiento | namespaces mnt/UTS, cgroup2, `O_NOFOLLOW` | PID, user, net e IPC, `ptrace` parcial, LSM y sandbox fuerte fuera del mínimo |
| Hardware | IOMMU/VT-d por BDF en QEMU, descriptores validados, KBI, Secure Boot/TPM2 en OVMF+swtpm | aislamiento DMA estricto por dispositivo/driver |
| Módulos | KMA ELF64 `ET_REL` (`.kma.meta`/`.kma.signature`), sin TLS, constructores ni W+X; Ed25519, keyring, revocación, símbolos por hash | endurecimiento, formalización y rotación de claves; KMA-M0 a M3 en QEMU |
| Canales laterales | fuera del MVP | KPTI y Spectre/Meltdown declarados límite |
| Suministro | toolchain fijada, `uefi` vendorizado, CSPRNG ChaCha20 (RDRAND/RDSEED), `getrandom` | SBOM, firmas y reproducibilidad en evolución |

KMA se empaqueta como `kavrion-module-<nombre>` (TOML, `modules.dep`, dependencia de versión); `kavrion-kernel-policy` usa el perfil `kavrion`, ofrece `arch-compat`, avisa o bloquea DKMS y bloquea kernels Linux salvo `--force`. Las pruebas cubren systemd 262, NetworkManager, dbus-broker y udev, sandbox con seccomp/namespaces/file caps, TPM y Secure Boot en QEMU, KMA con fixture manipulado, fuzzing de parsers y Loom/SPIN/Kani/Miri.

El checklist por entrega exige: (1) copias seguras, `EFAULT`, sin pánicos ni fugas; (2) W^X, guard pages, COW, refcounts y pins; (3) caps, seccomp y file caps reales, namespaces honestos; (4) descriptores y tablas validados, IOMMU, sin confiar en firmware o dispositivo; (5) structs con tests de tamaño/offset, `errno` correcto, fuzzing/LTP/diferencial; (6) toolchain pinneada, SBOM/firmas, secretos fuera del repo.

## 8. Límites abiertos

Ningún modelo elimina el riesgo. El monolítico paga un TCB grande; el microkernel traslada el coste a IPC y protocolos; el *framekernel* depende de la solidez de su marco y del riesgo de que el TCB crezca. Rust elimina clases de errores de memoria en código seguro, no errores lógicos, de concurrencia, de DMA ni de diseño de `unsafe`; la verificación formal cubre modelos y primitivas, no el kernel completo. IOMMU, Secure Boot, TPM y aislamiento DMA solo se demuestran en hardware real; canales laterales y cadena de suministro suelen quedar fuera del alcance inicial.

## Conclusiones

La seguridad de un kernel se sostiene sobre fronteras explícitas y controles comprobables: TCB acotado con `unsafe` auditado, protecciones de memoria, control de acceso en el punto de uso, IOMMU y arranque medido, y verificación con controles negativos. Los proyectos creíbles publican presupuesto de `unsafe`, pruebas y límites. En Kavrion los controles base están probados en QEMU; el aislamiento DMA estricto, los namespaces restantes, `ptrace`, LSM, canales laterales y la verificación de KASLR/TCB siguen como deuda declarada.

---

*Serie «La frontera del núcleo»: [índice](../introduccion-y-metodo/) · anterior: [Memoria, procesos e IPC — La frontera del núcleo — IV](../memoria-procesos-e-ipc/) · siguiente: [Sistemas de archivos y VFS — La frontera del núcleo — VI](../filesystems-y-vfs/).*
