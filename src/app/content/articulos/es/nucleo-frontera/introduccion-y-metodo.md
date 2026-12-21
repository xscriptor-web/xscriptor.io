---
title: "Diseño de kernels: marco de análisis y método — La frontera del núcleo — I"
description: "Revisión del diseño de kernels: definición y frontera userspace-kernel, criterios de evaluación ABI, TCB y evidencia, panorama de modelos, método de fuentes y límites."
keywords: ["diseño de kernels", "frontera userspace-kernel", "ABI de userspace", "KABI", "TCB", "framekernel", "metodología de investigación", "niveles de evidencia", "sistemas operativos", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 1
categories: ["Tecnología", "Investigación", "Sistemas operativos", "Diseño de kernels"]
image: "/images/blog/nucleo-frontera-1.webp"
---

# Diseño de kernels: marco de análisis y método — La frontera del núcleo — I

## Resumen

Esta primera parte establece el marco de análisis: qué es un kernel, qué funciones mínimas asume y por qué la frontera userspace-kernel concentra el riesgo. Se definen tres criterios —contrato ABI observable, TCB pequeño y auditable, y evidencia reproducible—, se resume el panorama de modelos y se describe el método con fuentes A, B y C, niveles E1–E5 y mediciones contextualizadas. Se declaran los límites y se presenta Kavrion y X como caso de estudio acotado.

## 1. Definición y funciones del kernel

Un kernel es el software privilegiado que media entre hardware y procesos de usuario. No se limita a ejecutar syscalls: determina qué puede observar y modificar cada proceso, cómo se reparte la CPU, qué memoria es visible y qué operaciones cruzan el privilegio. De ahí derivan cinco funciones mínimas:

- **aislamiento y multiplexación de CPU**: planificación, cambio de contexto, interrupciones y temporizadores;
- **gestión de memoria**: traducción de direcciones virtuales, protección de espacios, asignación y reclamación de páginas;
- **comunicación con el exterior**: syscalls, señales, IPC, sockets, archivos y dispositivos;
- **control de acceso**: credenciales, capacidades, permisos y aislamiento entre procesos y contenedores;
- **arranque y apagado**: firmware, carga del kernel, initramfs, `init` y transición a userspace.

Estas funciones son independientes del lenguaje y del modelo de organización; conviene evaluar qué garantiza cada diseño antes que cómo lo implementa.

## 2. La frontera userspace-kernel como superficie no confiable

La frontera crítica es userspace → kernel. Todo dato que la cruza procede de código sin privilegios y es no confiable: punteros, longitudes, descriptores, estructuras ABI, mensajes de red y datos de dispositivos. Un diseño seguro reduce las operaciones que cruzan la frontera y explicita sus reglas: copias desde y hacia usuario con comprobación de rango y desbordamiento, errores recuperables (`EFAULT`), fallos de página de usuario que terminan el proceso y no el kernel, y límites por proceso u objeto.

Otras cinco fronteras completan el análisis: kernel → hardware (DMA sin IOMMU ni validación de descriptores), red → kernel (parsers acotados), firmware → kernel (ACPI y checksums, datos no ejecutables), build → artefacto (toolchain fijada, SBOM y firmas) y módulos → kernel (ABI propia, versión, firma y privilegio mínimo). La parte V las desarrolla.

## 3. Criterios de evaluación: ABI, TCB y evidencia

La serie evalúa los kernels con tres criterios independientes del lenguaje y la popularidad.

**Contrato ABI observable.** La ABI de userspace permite ejecutar binarios existentes: números de syscall, convención de llamada, layouts, `errno`, flags, ioctls, semántica de `/proc` y `/sys`, netlink, ELF, señales y futex. Se mide ejecutando programas reales —glibc, bash, coreutils, systemd, NetworkManager, xpm, Mesa, compositores—, no solo tablas. El KABI interno de Linux (estructuras, símbolos y módulos `.ko`) es inestable y otro objetivo: la ABI de userspace puede reimplementarse sin código de Linux. La evaluación exige `-ENOSYS` para lo no implementado, distinguir stub correcto de aproximación peligrosa, registrar cada divergencia con motivo, impacto, pruebas y fecha, y no falsear `uname` ni versiones.

**Núcleo de confianza pequeño y auditable.** El TCB es el código cuya corrección es necesaria para la seguridad. El criterio exige mostrar dónde vive el `unsafe`, qué APIs seguras lo envuelven, qué compuertas automáticas impiden su expansión, cuánto pesa y qué partes tienen verificación formal o modelos de concurrencia. Un TCB reducido necesita APIs sólidas y control mecánico para ser una garantía.

**Evidencia reproducible.** Cada afirmación fuerte debe rastrearse hasta un log, comando o prueba. Un «verde» sin perfil, aceleración (KVM o TCG), CPUs, memoria, timeout y registro no es evidencia. Se usan controles negativos (romper la comprobación y confirmar que falla) y la escala de la sección 5.

## 4. Panorama de modelos de organización

Seis familias resumen los diseños; la tabla recoge organización, costes y ejemplos, y la parte II desarrolla modelos, TCB, handles con derechos y trade-offs.

| Modelo | Organización | Ventajas | Costes | Ejemplos |
|---|---|---|---|---|
| Monolítico | Servicios y drivers comparten espacio y privilegios | Llamadas directas, rendimiento, arranque simple | TCB grande; un driver defectuoso afecta a todo | Linux, BSD, Ferrite, Rux |
| Microkernel | Solo IPC, scheduling y memoria en kernel; drivers y FS en userspace | Aislamiento y reinicio de servicios | Coste de IPC, cambios de contexto, protocolos | seL4, Redox, QNX |
| Framekernel | Un espacio de direcciones; un marco encapsula el `unsafe`; servicios en Rust seguro | Rendimiento cercano al monolítico, TCB acotado, APIs seguras | Disciplina de APIs y dependencias; riesgo de TCB creciente | Asterinas, Kavrion |
| Unikernel | Kernel y aplicación enlazados en una imagen | Tamaño y superficie mínimos | No ejecuta userspace general ni escritorios | MirageOS, apps especializadas |
| Híbrido / multi-ABI | Núcleo común con personalidades para varias ABI | Reutiliza objetos entre ABI | Traducción y pruebas multiplicadas | Scarlet, Windows NT |
| Userspace kernel | La capa de compatibilidad corre sobre otro kernel | Aislamiento y portabilidad | Dependencia del anfitrión; rendimiento y hardware limitados | gVisor, WSL1, FTL |

Los proyectos reales ocupan posiciones intermedias: Ferrix mantiene un kernel monolítico pero mueve drivers a ring 3 con IOMMU; Asterinas y Kavrion adoptan framekernel; Zinnia es modular con drivers ELF; Scarlet combina un núcleo nativo con personalidades Linux, Android y xv6 sobre objetos comunes. La clasificación es orientativa.

## 5. Método, fuentes y niveles de evidencia

El compendio separa tres tipos de fuente y dos planos: el caso local y la investigación pública comparada.

| Nivel | Fuente | Uso | Precauciones |
|---|---|---|---|
| A | Código, documentación y mediciones locales reproducibles | Arquitectura, mecanismos, comandos, límites, tamaños y pruebas | La documentación puede estar desfasada; indicar fecha, perfil, aceleración y comando |
| B | Repositorios, documentación pública, releases y checklists | Matriz comparativa, patrones, lecciones y requisitos de Wayland/DRM | Cifras autodeclaradas; contrastar con tests, releases y logs; verificar licencia |
| C | Resúmenes secundarios, prensa y discusiones | Descubrimiento inicial | No usar como evidencia única de capacidades o rendimiento |

Para el caso local se leyó la documentación de autoridad (arquitectura, diseño por subsistema, estándares, roadmap, ADR) y la de cada componente; se revisó el código cuando una cifra o comportamiento crítico lo exigía; se examinaron comandos, logs, artefactos y fechas de pruebas; se contaron archivos `.rs` excluyendo `target/`, `.git/`, `vendor/`, `.local/` y herramientas con workspace propio; y se midieron binarios e imágenes con `stat`. El conteo usa líneas de archivo —tests inline y comentarios incluidos— y se fecha. El tamaño de la ISO incluye kernel live, initramfs, rootfs squashfs, cargadores y metadatos, y varía con perfil, caché y fecha; un initramfs oficial de 13 KiB no se compara con un live de Arch de ~236 MiB.

En rendimiento se usan `Startup finished in ...` de systemd y el tiempo de pared hasta login en el log de serie; se separan kernel/initramfs y userspace, y firmware y stub se miden con marcas tempranas. Toda medición indica perfil, release/debug, KVM/TCG, CPUs, RAM y rootfs. La comparación con Linux exige mismo hardware, rootfs y servicios, separando userspace puro de kernel+init+userspace.

Para proyectos externos se combinó descubrimiento por palabras clave (`rust kernel linux abi compatible`, `wayland kernel language:Rust`), lectura de READMEs, verificación de identidad, licencia y rama por defecto (relevante en reescrituras como Zinnia), documentación primaria (`ARCHITECTURE`, `TESTING`, `ROADMAP`, `BENCHMARKS`, issues y PRs), inspección del árbol, clasificación en Tier A, Tier B o adyacente, y extracción de lecciones.

Los criterios de calidad son triangulación (código, log o documentación; en externos, README más tests o releases), trazabilidad (cada cifra enlaza a una fuente; lo no verificado se marca), separación de niveles (origen explícito), actualidad (instantánea fechada) y neutralidad (también límites y fracasos).

| Nivel | Definición y ejemplo | Confianza |
|---|---|---|
| E1 | Medido localmente y reproducible con log, como `Startup finished in 3,8 s` en una VM | Alta para ese entorno; no generalizable |
| E2 | Test verde en el repositorio, como 2797 de workspace o 729 de `mkxiso` | Alta para lo que cubre; puede no cubrir integración real |
| E3 | Documentado sin log, como líneas o tamaño de binario en un README | Media; verificar en código o artefacto |
| E4 | Declaración externa de capacidad, como «ejecuta GNOME Wayland» en un README sin logs | Baja hasta verificar releases o tests |
| E5 | Rumor o resumen secundario | Muy baja; solo descubrimiento |

Las cifras locales se etiquetan con fecha y contexto E1–E3; las externas, como E3 o E4 salvo evidencia pública fuerte. La popularidad no mide relevancia técnica: proyectos pequeños de la instantánea aportan prácticas concretas.

## 6. Límites, comparabilidad y actualización

El corte de Kavrion y X es del 2026-12-20; el de los proyectos externos, del 2026-12-18. Ambos árboles cambian, por lo que tamaño, rendimiento y estrellas pueden quedar obsoletos. No se ejecutaron pruebas nuevas: se recopilan resultados existentes y se miden tamaños de árbol y artefactos. Tampoco se clonó y ejecutó cada proyecto externo; las capacidades autodeclaradas se contrastan con fuentes primarias, tests, releases y límites explícitos, pero las tablas son orientativas, no auditorías legales.

La comparabilidad es limitada: los criterios de «kernel», «userland» y «soporta Wayland» varían, y las métricas de líneas dependen de si incluyen tests, comentarios o herramientas. Las licencias se resumen en SPDX según metadatos; antes de reutilizar código hay que revisar `LICENSE` y `NOTICE`. No se publican secretos ni datos de infraestructura.

La actualización es un procedimiento fijo: detectar un cambio de arquitectura, rendimiento, pruebas, release o estado; corregir la cifra en el documento temático; añadir fecha y comando; actualizar estado y riesgos; revisar enlaces; y registrar fuentes nuevas con fecha. Una afirmación está verificada cuando hay procedimiento reproducible, entorno y log, una prueba que falla si la funcionalidad se rompe —idealmente con control negativo—, limitaciones escritas y, en externos, fuente primaria con tests o release.

## 7. Caso de estudio: Kavrion y X

Kavrion y la distribución X son un caso de estudio acotado, con datos medidos localmente y límites propios. No son el tema único ni el marco de juicio para otros proyectos; los criterios se aplican también a Linux, BSD, seL4, QNX, Redox, Asterinas, Ferrix, Ferrite, Rux, Zinnia, Scarlet y justOS.

| Aspecto | Datos de la instantánea 2026-12-20 |
|---|---|
| Kernel | Kavrion, escrito en Rust |
| Modelo | Framekernel: un espacio de direcciones; TCB en `kernel-core` y `arch/x86_64`; servicios en Rust seguro |
| Contrato | ABI de userspace Linux x86_64; no implementa el KABI interno de Linux ni carga módulos `.ko` |
| Distribución | X |

La comparación con otros proyectos se apoya en fuentes públicas; las afirmaciones sobre Kavrion, en código, documentación y mediciones locales. El caso ilustra decisiones con evidencia local y no extrapola conclusiones a todos los kernels. Las partes siguientes desarrollan cada capa del diseño y cierran con estado del arte, patrones y agenda.

## Conclusiones

El marco propuesto separa tres preguntas que suelen mezclarse: qué contrato ofrece el kernel al userspace, qué código debe ser correcto para sostener la seguridad y qué evidencia respalda cada afirmación. La frontera userspace-kernel es el punto de mayor riesgo y el criterio práctico para juzgar diseños: un TCB reducido exige APIs seguras sólidas y expresivas, y una ABI amplia exige ejecutar programas reales con semántica correcta. El método de fuentes A/B/C, niveles E1–E5 y mediciones contextualizadas compara proyectos con madurez desigual sin convertir cifras autodeclaradas en hechos. Los límites son explícitos: instantánea fechada, ausencia de campañas nuevas de pruebas y comparabilidad parcial. La parte II entra en los modelos de organización, la frontera de confianza, los handles con derechos y sus trade-offs.

**Partes de la serie**

1. [Diseño de kernels: marco de análisis y método — La frontera del núcleo — I](../introduccion-y-metodo/) — Qué es un kernel, qué problemas resuelve, con qué criterios se evalúa y cómo se investigó; alcance y método de la serie.
2. [Modelos de organización y frontera de confianza — La frontera del núcleo — II](../modelos-de-kernel-y-frontera-de-confianza/) — Comparación de modelos de organización, núcleo de confianza, handles y derechos, y trade-offs entre rendimiento, aislamiento y verificabilidad.
3. [ABI, syscalls y compatibilidad — La frontera del núcleo — III](../abi-syscalls-y-compatibilidad/) — Qué es la ABI de userspace, cómo se implementa el contrato Linux x86_64, niveles L0–L6, ENOSYS honesto y verificación de compatibilidad.
4. [Memoria, procesos e IPC — La frontera del núcleo — IV](../memoria-procesos-e-ipc/) — Memoria física y virtual, page cache, procesos e hilos, señales, planificación, IPC y mecanismos de aislamiento.
5. [Seguridad y aislamiento — La frontera del núcleo — V](../seguridad-y-aislamiento/) — Modelo de amenazas, TCB y unsafe, protecciones de memoria, control de acceso, IOMMU y métodos de verificación.
6. [Sistemas de archivos y VFS — La frontera del núcleo — VI](../filesystems-y-vfs/) — VFS, resolución de rutas y montajes, ext4, tmpfs, overlay, consistencia, page cache, permisos y notificaciones.
7. [Redes, drivers y hardware — La frontera del núcleo — VII](../red-drivers-y-hardware/) — Pila de red y TCP/IP, DHCP y netlink, modelos de drivers, módulos KMA, IOMMU/DMA y pruebas de hardware.
8. [Gráficos y sesión Wayland — La frontera del núcleo — VIII](../graficos-y-wayland/) — DRM/KMS, GEM, evdev, Mesa llvmpipe, sesión Wayland, requisitos de escritorio y comparación entre kernels.
9. [Arranque, empaquetado y ciclo de vida — La frontera del núcleo — IX](../arranque-empaquetado-e-instalacion/) — UEFI, initramfs, formatos de imagen, empaquetado, instalador, ISO en línea, actualización y ciclo de vida.
10. [Tamaños, rendimiento y validación — La frontera del núcleo — X](../tamanos-rendimiento-y-validacion/) — Medición de tamaños, arranque y rendimiento; pirámide de pruebas, ABI diferencial, fuzzing y reproducibilidad.
11. [Estado del arte: kernels en Rust — La frontera del núcleo — XI](../estado-del-arte-kernels-rust/) — Ferrix, Ferrite, Rux, Zinnia, Asterinas, Scarlet, justOS y otros: comparación, lecciones y brechas para ejecutar escritorios.
12. [Patrones, riesgos y agenda abierta — La frontera del núcleo — XII](../patrones-riesgos-y-agenda/) — Patrones y antipatrones, riesgos abiertos, agenda de investigación, glosario, licencias y conclusiones.

---

*Serie «La frontera del núcleo»: [índice](../introduccion-y-metodo/) · siguiente: [Modelos de organización y frontera de confianza — La frontera del núcleo — II](../modelos-de-kernel-y-frontera-de-confianza/).*
