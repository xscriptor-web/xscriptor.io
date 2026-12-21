---
title: "Tamaños, rendimiento y validación — La frontera del núcleo — X"
description: "Estudio de mediciones de tamaño, arranque y rendimiento, presupuestos de memoria, pirámide de pruebas, ABI diferencial, fuzzing, verificación formal y reproducibilidad."
keywords: ["rendimiento", "benchmark", "arranque", "QEMU", "OVMF", "KVM", "ABI diferencial", "fuzzing", "verificación formal", "reproducibilidad", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 10
categories: ["Tecnología", "Investigación", "Sistemas operativos", "Rendimiento y pruebas"]
image: "/images/blog/nucleo-frontera-10.webp"
---

# Tamaños, rendimiento y validación — La frontera del núcleo — X

## Resumen

Esta parte revisa cómo se mide y valida un kernel: condiciones, tamaños, binarios, imágenes, memoria, rendimiento de arranque, pirámide de pruebas, ABI diferencial, fuzzing, verificación formal y reproducibilidad. Usa Kavrion/X (2026-12-17/20) como ejemplo acotado y compara Rux, Ferrite, Ferrix y Asterinas.

## 1. Método de medición y niveles de evidencia

Las cifras son de instantánea: código y binarios del 2026-12-20; rendimiento y tests de mediciones documentadas (2026-12-17/19), con perfil, máquina, carga y versión. La evidencia va de E1 (medición local con log) y E2 (test verde) a E3 (documentado), E4 (capacidad autodeclarada) y E5 (rumor); un E1 no se generaliza.

Fijar escenario es obligatorio: perfil release o debug (~3× más lento y agota timeouts), KVM o TCG, CPUs/RAM, versión y timeout. Toda validación registra comando, perfil, aceleración, CPUs/RAM, log, marcadores, fallos, avisos, fecha y versión; sin eso, un “verde” no es evidencia.

El método separa fases (firmware, stub, kernel, initramfs, systemd y primer uso), repite para dar rango y mediana, contrasta reloj de pared con `Startup finished in ...`, registra logs y compara con el mismo rootfs y hardware.

Para comparar fuentes hay niveles A (código, documentación y mediciones propias), B (repositorios y documentación pública de otros kernels) y C (resúmenes y notas). Las cifras externas se contrastan con tests, releases y logs; publicar comando y entorno, y aplicar el mismo criterio en ambos lados, son requisitos de comparabilidad.

## 2. Tamaños de código y límites

Las líneas no miden calidad; dimensionan esfuerzo y peso relativo. Como los criterios varían (tests inline, generados, userland, comentarios), comparar exige el mismo criterio o `cloc`/`tokei`. La medición (2026-12-20) cuenta `.rs` con tests inline, blancos y comentarios y excluye `target/`, `vendor/`, `.local/`, herramientas y scripts.

| Componente | Archivos `.rs` | Líneas `.rs` |
|---|---:|---:|
| `repos/kernel` | 282 | 121.698 |
| `repos/kernel-fs` | 100 | 39.046 |
| `repos/kernel-drivers` | 91 | 40.574 |
| `repos/kernel-core` | 58 | 18.810 |
| `repos/kernel-net` | 56 | 18.240 |
| `repos/kernel-gfx` | 28 | 8.647 |
| `repos/kernel-libs` | 31 | 10.174 |
| `repos/kernel-abi` | 15 | 2.698 |
| `repos/kernel-tests` | 23 | 10.045 |
| `repos/kernel-user` | 6 | 1.356 |
| `repos/kernel-tools` | 2 | 1.133 |
| `repos/kernel-boot` | 2 | 257 |
| `libs/ext4-ro` | 37 | 11.203 |
| `libs/free-list-alloc` | 2 | 910 |
| **Total** | **733** | **284.791** |

El grueso está en servicios (`kernel`, `kernel-fs`, `kernel-drivers`, `kernel-net`); el TCB (`kernel-core`/arquitectura y `kernel-abi`/`boot`) es fracción pequeña, coherente con el framekernel. Límites: 600 líneas blando y 800 duro; `unsafe` prohibido fuera del TCB (deuda documentada para loader, copias e init), objetivo < 5 %; 14 miembros, 13 repositorios; Rust 1.100.0; targets `x86_64-unknown-none`/`x86_64-unknown-uefi`; dependencia `uefi = "=0.42.0"`.

Fuera del caso, Rux suma 454k líneas (453.501 en `kernel/`, 97 % Rust), `unsafe` de 4.427 líneas (1,16 %, 21 archivos auditados), 349 syscalls y ~2.706 casos; Asterinas supera 250k (~200k Rust) con TCB ~14 % en OSTD, 240+ syscalls y 4 arquitecturas; Ferrite ronda 60k líneas Rust entre kernel, loader UEFI y vDSO; Zinnia cita 14,60 s de build y ~7.390 archivos/4,0 GiB. Kavrion queda en el rango pequeño o mediano; las líneas no miden calidad.

Las líneas tampoco reflejan generación, cobertura ni dificultad: Rux y Asterinas acompañan la cifra con presupuesto de `unsafe`, syscalls y pruebas. Sirven para esfuerzo, no corrección.

## 3. Binarios, imágenes y presupuesto de memoria

Los binarios dependen de release/debug, features y configuración; las imágenes, del perfil y de lo embebido. Las cifras (2026-12-20) son `stat` de release.

| Artefacto | Tamaño |
|---|---:|
| `kernel-uefi.efi` release | 3.653.120 B (~3,48 MiB) |
| `initramfs.cpio` oficial | 13.312 B (~13 KiB) |
| `vmlinuz-linux` + `initramfs-linux.img` live | 17.478.144 B (~16,7 MiB) + 247.748.458 B (~236 MiB) |
| ISO online | ~1,2 GiB |

Las cifras live son de Linux/archiso y el initramfs oficial no incluye rootfs. Cifras previas (`BOOTX64.EFI` ~4,6 MiB, initramfs ~20,1 MiB) son configuraciones distintas, no contradicciones si se cita fecha y perfil.

| Recurso o límite | Valor |
|---|---|
| Región alta de usuario | 1 GiB |
| Page cache global | 4096 páginas = 16 MiB, bypass ≥128 KiB |
| `dir_cache` / read-ahead ext4 | 16.384 entradas LRU / 8 bloques |
| Heap UEFI | 512 MiB |
| Procesos / fds / ruta | 2048 / 4096 / 4 KiB |
| RAM de VM / objetivo idle | 4–16 GiB / < 128 MiB |

El presupuesto de imagen y memoria se fija por capas: kernel, initramfs, rootfs y estado en ejecución. Las imágenes live se comparan con cuidado porque el initramfs de archiso incluye firmware y módulos y el rootfs comprimido domina el total; proyectos como vibeOS (10,8 MiB) o justOS (A/B de 24 MiB) optimizan el despliegue completo. Los valores de memoria son techos de diseño y deben contrastarse con RSS real; los stacks de 16 KiB con guard page de Rux son referencia externa.

## 4. Rendimiento de arranque, operaciones y regresiones

| Fecha y escenario | Arranque | Desglose |
|---|---|---|
| 2026-12-17, imagen instalada KVM | ~28 s de pared hasta login | `Startup finished in 250 ms (kernel) + 24,897 s (userspace) = 25,148 s`; local-fs 11,793 s; sysinit 22,375 s |
| 2026-12-19, perfil full instalado KVM | `Startup finished` 3,65–4,37 s (mediana 3,82 s); login 5,62–6,71 s (mediana 5,81 s) | kernel 124–156 ms + userspace 3,52–4,22 s |
| Linux sobre el mismo rootfs | total 6,3–8,2 s; login 9,5–13,7 s | userspace ~2,8 s; kernel+initrd 3,4–5,3 s |

El cuello de los 28 s estaba en userspace y FS, no en el kernel; las ganancias vinieron de cachés, systemd y servicios. Kavrion gana en kernel+init y total/pared; Linux en userspace puro. Las cifras de 28 s y 3,8 s son configuraciones distintas.

Optimizaciones: `dir_cache` ext4 (LRU 16.384) e inodo cache con referencias débiles bajaron `stat /usr/bin/ls` de 1,004 ms a 0,068 ms y `scandir+stat /usr/bin` de 1.365,6 ms a 186,7 ms; se sumaron page cache con bypass, read-ahead, ext4 in-place con getdents/readdir cacheados y `timeout 0`.

Objetivos: syscall trivial ~0,66 µs (< 1 µs en QEMU); arranque a rootfs < 5 s (~3,8 s en KVM); `cyclictest` p99 < 1 ms. Una regresión > 10 % por release obliga a investigar; faltan guardas automáticas para todas las métricas.

El rendimiento se juzga por presupuestos por subsistema (alloc/reclaim, scheduler, FS, IRQ, IPC) y guardas en CI, no por un único arranque. Rux publica latencias de scheduler (pick 89–98 ns, lock 241–273 ns, cambio de contexto 1,23 µs) y compuertas; Ferrite prueba hasta 24 CPUs con run queues y tickless. Un soak de horas con 4 CPUs y cero pánicos mide estabilidad, no velocidad; ambos ejes cuentan, y optimizar sin perfil suele mejorar la parte equivocada.

## 5. Pirámide de pruebas, suites, builds y smokes

Un requisito sin prueba no está implementado; la calidad se mide con hitos ejecutables, regresiones cubiertas y evidencia reproducible.

| Nivel | Qué prueba | Dónde | Evidencia |
|---|---|---|---|
| 1 | Lógica pura: FS, parsers, allocadores, ABI, red | Host | `cargo test`, property tests |
| 2 | Syscalls y ABI frente a Linux | Host e invitado | fixtures, diferencial, LTP/strace |
| 3 | Arranque, initramfs, shell, systemd, login | QEMU/OVMF | smokes y logs de serie |
| 4 | Paquetes, red, Mesa/Wayland, KBI | QEMU/OVMF | xpm, NetworkManager, smokes |
| 5 | Instalación y sistema instalado | QEMU/OVMF | xinstall, cidata, E2E |
| 6 | Estrés, caos, formal, hardware, rendimiento | Host, QEMU, lab | SMP, power-cut, soak, Loom/Kani/Miri |

La pirámide responde al coste: los tests de host atrapan parsers, allocadores y layouts; los smokes QEMU/OVMF cubren arranque e integración; hardware y soak se reservan para lo no simulable. Ferrix separa lógica pura en `src/lib` para fuzz, Miri y Loom; Ferrite integra lockdep SMP y diferenciales. Sin control negativo ni log, un test no acredita lo que cubre.

Comprobaciones host: `cargo fmt --check`, `cargo test --workspace --offline -- --test-threads=1`, `cargo clippy --workspace --all-targets --offline -- -D warnings`, clippy UEFI (`--features uefi --bin kernel-uefi` target `x86_64-unknown-uefi`) y `cargo check --target x86_64-unknown-none`; sin `--all-features`.

| Suite (2026-12-19) | Resultado |
|---|---|
| Workspace | 2797 ejecutados, 0 fallos, 1 ignorado |
| `kernel-packaging/tests/run.sh` | verde (≥204 checks antes) |
| `mkxiso` / `xpm` / `xpkg` / `xpm-aur` | 729 rootless / 585 / 335 / 83 |
| `sb-sign-test` | omitible sin herramientas; no contar como verde |

Cortes previos (2026-12-17): kernel 940, kernel-fs 340, kernel-abi 45, ext4-ro 31; el total subió a 2592 y luego 2797.

Builds: kernel `x86_64-unknown-none --release`, stub UEFI `--features uefi`, imagen/ESP `xtask image`, ejecución/captura `xtask run`/`screenshot`, fuentes `xtask dist`. Release es obligatorio para F6 (debug ~3× más lento); cambios en fixtures exigen reconstruir el initramfs.

Smokes QEMU/OVMF: `boot-smoke`, `matrix-smoke`, KMA, filemap, PTY, Mesa, Wayland, sandbox, high, TPM y Secure Boot. La matriz cruza KVM/TCG; CPUs 1/4/8; RAM 512 MiB/4/16 GiB; OVMF UEFI, TPM o Secure Boot; disco virtio-blk/NVMe/AHCI; entrada virtio-input/xHCI/PS/2; red virtio-net/e1000e/r8169; GPU virtio-gpu 2D/headless/GOP; build release/debug; arranque kernel+initramfs, KBI+systemd-boot o ISO UEFI/BIOS.

## 6. ABI diferencial, caos, verificación formal y reproducibilidad

El ABI diferencial ejecuta el mismo binario u operación en Linux anfitrión e invitado y compara salida, `errno`, structs y efectos; es el patrón de Ferrite (`compare.sh`), Lynux y OchraOS. Cada divergencia se registra (Rux: 38 entradas); las suites tipo LTP (`syscalls/`, `fs/`, `mm/`, `sched/`) sirven de *forcing function* (Rux: 1.139/1.869 LTP y 2.706 casos). Complementan `strace`, fixtures y pruebas `#[repr(C)]`.

Bugs que enseñan: completions de poll/epoll en el slot del hilo en vez del líder causaban fallos de GLib/NetworkManager y `POLLNVAL` falsos; `/proc/status` sin máscaras de señales rompía systemd; `brk` shrink corrompía el heap de PID 1; `execve` de Static-PIE exigía ET_DYN sin `PT_INTERP` y auxv; `mremap` era necesario para Mesa/LLVM.

Estrés, caos y formal: `cargo-fuzz` cubre parsers ELF, cpio, ext4, red, ACPI e ioctls, con corpus y regresiones; syzkaller espera superficie L2/L3 estable. La inyección de fallos toca asignación, IRQ, DMA y FS, con QEMU muerto durante escrituras y comprobación de `e2fsck`/montaje; el estrés SMP cubre locks, migración, IPIs y TLB shootdown. Ferrix verifica btrfs con `btrfs check` tras cientos de cortes de QEMU. Loom y SPIN modelan mutex PI, timers, locks y scheduler (Rux: 8 Loom y 4 SPIN); Kani, CBMC y Miri atacan `unsafe`, refcounts, page tables y parsers (Rux: 164 Kani; Ferrite: Loom/Kani/CBMC); el soak exige horas con 4 CPUs y cero pánicos (Rux: 2.100 s para GNOME).

La prioridad formal sigue el coste del fallo: futex, mutex PI, page tables, timers y allocadores antes que el kernel completo. Kani y CBMC prueban `unsafe` y refcounts; Loom y SPIN exploran interleavings pequeños; Miri detecta `undefined behavior`; el fuzzing cubre entrada no confiable. Los modelos deben permanecer cerca del código.

Reproducibilidad: build offline con `vendor/` y `rust-toolchain.toml`; `SOURCE_DATE_EPOCH`; timestamps reproducibles en mksquashfs, serial/volume ID invariantes en FAT, tar/cpio determinista, PE/GRUB SBAT determinista y doble build comparado; SBOM (`pkglist`, `sbom.spdx.json`), SHA-256/512, firmas GPG/CMS/PE, Secure Boot y TPM. Claves de release fuera del repositorio; las de laboratorio no son de producción.

## 7. DoD, reporte y cultura de evidencia comparada

Una definición operativa de terminado exige formato limpio; tests del workspace o crate afectado en verde; clippy sin avisos y clippy/check UEFI y `x86_64-unknown-none`; smokes afectados y F6 release; documentación actualizada; checklist de seguridad sin violaciones de tamaño, `unsafe` o dependencias; y evidencia enlazada (logs, comandos, resultados). Reportar incluye archivos cambiados, APIs, tests, resultado de `check`/`test`, lint, smokes con comando, perfil, aceleración, timeout y log, limitaciones, trabajo diferido y documentación.

La cultura comparada distingue a los maduros: Rux publica presupuesto de `unsafe` con compuerta, 1.190 tests de host (118 suites de propiedades), 164 Kani, 8 Loom, 4 SPIN, Miri nocturno, LTP, 38 divergencias y soak de GNOME; Ferrite tiene 9 suites (ABI, red, ext4/JBD2, USB, lockdep SMP, parsers, Loom/Kani), `compare.sh`, `selfhost.sh`, fuzzers, soak y netconsole; Ferrix verifica etapas con controles negativos, fuzz/Miri y `btrfs check` tras cientos de cortes; Asterinas usa OSDK, `ktest` y xfstests; Moss, 230+ tests y `usertest`. El control negativo es método: romper la comprobación y ver que el test falla.

Publicar límites es parte de la evidencia: los proyectos creíbles declaran qué no está terminado. Sin límites o logs, las cifras espectaculares pierden confianza; la reproducibilidad pesa más que la magnitud. En Kavrion sus cifras valen para las instantáneas indicadas.

## 8. Caso de estudio: Kavrion y X

Estado de validación al 2026-12-20:

| Área | Última evidencia |
|---|---|
| Host workspace | 2797 tests, 1 ignorado; fmt/clippy limpios (2026-12-19) |
| Herramientas | xpm 585, xpkg 335, xpm-aur 83; mkxiso 729; packaging verde |
| Arranque ISO | UEFI GRUB verificado; kernel live muestra versión Linux |
| Autoinstalación online | 41 paquetes core y 42 con `cowsay`, `KAVRION_INSTALL_DONE`, identidad X |
| Full + Hyprland | 111 paquetes, 117 checks; no repetido sobre ISO 2026-12-20 |
| Instalador / hardware | interactivo pendiente en VM; hardware y GPU fuera del MVP |

E2E: el offline histórico instaló core con ~210 paquetes (36 obligatorios) en ~46–58 s y arrancó en ~28 s; la ISO online del 2026-12-20 cerró core con 41 y core+`cowsay` con 42 hasta `KAVRION_INSTALL_DONE` con identidad X; `full`+Hyprland previo (111 paquetes, 117 checks, AUR) no se repitió. El sistema instalado se prueba arrancando el disco con UEFI/OVMF (systemd-boot → KBI → Kavrion → initramfs → ext4 → systemd → login) y verificando identidad, `systemctl --failed`, `journalctl -b`, red y shell, incluida la regresión de máscaras de señales en `/proc/<pid>/status` (`SigPnd/ShdPnd/SigBlk/SigIgn/SigCgt`).

Límites abiertos: instalador interactivo, marca visible sin “Linux”, hardware físico, GPU acelerada, reproducibilidad bit a bit, firma de release, TPM físico y repetición de `full` sobre la ISO vigente.

## Conclusiones

Medir y validar son parte del diseño del kernel: exigen escenario fijado, fases separadas, repetición, logs y comparación justa. El binario es moderado, el cuello de arranque estuvo en FS y userspace, y las cachés dominaron la mejora; los objetivos de rendimiento deben volverse guardas automáticas. La validación madura combina tests de host, ABI diferencial, smokes QEMU/OVMF, E2E, caos, fuzzing, modelos formales, reproducibilidad y hardware real. Kavrion cubre host, smokes y E2E online; le faltan suite diferencial amplia, LTP/xfstests, soak largo, hardware físico, firma y reproducibilidad completa.

---

*Serie «La frontera del núcleo»: [índice](../introduccion-y-metodo/) · anterior: [Arranque, empaquetado y ciclo de vida — La frontera del núcleo — IX](../arranque-empaquetado-e-instalacion/) · siguiente: [Estado del arte: kernels en Rust — La frontera del núcleo — XI](../estado-del-arte-kernels-rust/).*
