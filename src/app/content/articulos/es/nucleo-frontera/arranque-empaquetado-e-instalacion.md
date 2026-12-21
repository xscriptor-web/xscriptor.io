---
title: "Arranque, empaquetado y ciclo de vida — La frontera del núcleo — IX"
description: "Revisión de la cadena de arranque UEFI, formatos de imagen, initramfs, empaquetado del kernel, instaladores, medios live, ciclo de vida y cadena de suministro."
keywords: ["UEFI", "systemd-boot", "UKI", "initramfs", "Secure Boot", "TPM", "reproducibilidad", "empaquetado de kernel", "instalador", "ISO live", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 9
categories: ["Tecnología", "Investigación", "Sistemas operativos", "Arranque"]
image: "/images/blog/nucleo-frontera-9.webp"
---

# Arranque, empaquetado y ciclo de vida — La frontera del núcleo — IX

## Resumen

Esta parte revisa la cadena de arranque UEFI, formatos de imagen, A/B y rollback, initramfs, empaquetado y política del kernel, instaladores, medios live y cadena de suministro. Compara Ferrix, Ferrite, Rux, Zinnia, Asterinas, justOS y Scarlet (instantánea 2026-12-18) y usa Kavrion/X (instantánea 2026-12-20) como caso acotado.

## 1. Cadena de arranque: etapas y responsabilidades

En x86_64 UEFI, cada etapa del arranque valida lo que recibe: firmware y cargador no pertenecen al núcleo de confianza del kernel.

| Etapa | Responsabilidad | Contrato |
|---|---|---|
| Firmware UEFI | POST, memoria, PCIe, elección de entrada | Mapa de memoria, GOP, RSDP |
| Cargador o stub | Cargar kernel, cmdline e initrd | PE UEFI, Limine, GRUB, systemd-boot, PVH o protocolo Linux |
| Kernel | Arquitectura, memoria, scheduler, VFS y drivers | `BootInfo` versionado con *magic* y versión, cmdline, initrd |
| Initramfs | Resolver `root=`, montar raíz y pseudo-filesystems, ejecutar init | `root=`, UUID o etiqueta, `argv` |
| Init y userspace | PID 1, targets, getty, login, servicios | systemd u otro init |

El contrato cargador-kernel debe ser explícito y versionado: `BootInfo` con *magic*, versión, rangos de memoria, initrd y cmdline; el kernel valida rangos, alineación y checksums y no ejecuta datos del cargador. Linux usa stub EFI, GRUB o systemd-boot. Buenas prácticas: initramfs reducido, kernel y entrada previos como respaldo, verificar la imagen antes de cambiar el `default`, y Secure Boot, firmas y TPM dentro de una política de recuperación. Probar en OVMF con Secure Boot no equivale a una cadena de confianza de producción.

## 2. Formatos de imagen de arranque, A/B y rollback

La UKI (*Unified Kernel Image*) es un PE con kernel, initramfs, cmdline y metadatos en secciones; `systemd-stub` las expone y systemd-boot puede arrancarla. Aporta actualización atómica, firma PE y medición TPM, pero depende del protocolo Linux y del utillaje de `systemd-stub`. Una imagen propia con initramfs embebido desacopla el formato y sirve cuando el kernel no implementa el stub EFI de Linux; a cambio exige especificación, herramientas, firma y verificación propias.

La actualización A/B conserva dos ranuras o una pareja actual-anterior con versión y checksum. Antes de cambiar el `default` se verifica la candidata; la entrada previa debe seguir arrancando y el rollback se prueba. Los casos límite son corte de energía, ESP llena, versión corrupta y downgrade. La ESP FAT32 sin journaling exige orden de escritura, copias y verificación. justOS usa A/B de 24 MiB con SHA-256 y `BOOT.CTL`; Ferrix, A/B con respaldo, verificación y etapas 0–12 verificadas en x86_64, AArch64 y ARMv7-A; OchraOS, A/B con EROFS. El coste es espacio, recolección de ranuras y coordinación con cargador y TPM.

## 3. Initramfs mínimo y rootfs real

El initramfs es un archivo temporal que el kernel descomprime en memoria para ejecutar un userspace temprano: localiza la raíz real, prepara su acceso y ejecuta `init`, sin sustituir al sistema instalado. Incluye el driver de almacenamiento y módulos necesarios, resuelve `root=` por dispositivo, UUID o etiqueta, monta capas de bloque y pseudo-filesystems con permisos correctos (`/run` 0755, `/dev/shm` 1777), copia la resolución DNS, arma un `argv` terminado en NUL y diagnostica la ausencia de raíz.

La separación initramfs/rootfs reduce superficie y tiempo: en Linux lo generan mkinitcpio, dracut o booster y se regenera con el kernel; en live incluye firmware y módulos y crece mucho; las comparaciones de tamaño deben distinguir ambos casos. Kernel e initramfs se firman, versionan y actualizan como unidad; resolver `ConditionNeedsUpdate` con `touch /usr` y `systemd-update-done` evita trabajo en el primer arranque.

## 4. Empaquetado del kernel, política y distribución de fuentes

El kernel es un paquete crítico: provee `linux` en sistemas tipo Arch, entra en conflicto con otros kernels, incluye imagen, initramfs, cabeceras, scripts y política. Separar datos y política del binario permite cambiar reglas sin recompilar. Una política declarativa con hooks de sincronización, recarga e índice de módulos aplica guardas consistentes y, en modo *fail-closed*, rechaza transacciones sobre kernel, arranque o módulos si falta o es inválida. Una ABI de módulos propia, versionada, firmada y separada de Linux evita emular KABI y cargar `.ko`, a cambio de declarar la versión de kernel.

Ferrite usa PKGBUILDs de Arch y escritorio Wayland con labwc/wlroots; Ferrix combina userland propio y binarios Debian; Rux parte de Ubuntu 22.04/24.04; Zinnia usa bootstrap tipo Void/xbps con drivers ELF desde initrd; justOS instala Debian sobre JustFS; Asterinas usa AsterNixOS y Nix; Scarlet compone bundles multi-ABI. Un tarball con `vendor/`, scripts y SHA-256 documenta el árbol, pero no es release firmado: este exige firma de artefactos, fuente reproducible y SBOM.

## 5. Instaladores: flujo, perfiles y validación

El instalador es un orquestador con estados verificables: comprueba UEFI, herramientas, activos, red y espacio; configura disco, modo *wipe* o dualboot, ESP, idioma, teclado, zona horaria, hostname, credenciales y perfil; particiona GPT con ESP FAT32 y raíz ext4 o prepara hueco libre; formatea, monta, instala paquetes en línea o desde repositorios locales, copia kernel, initramfs y herramientas, configura identidad, usuarios, grupos y shell, provisiona servicios y entradas, valida y desmonta.

La validación posterior revisa montajes y UUID, paquetes requeridos, ausencia de kernels no permitidos, ejecutables clave, diseño del kernel y entradas, identidad, locale, fstab, usuario, grupos, servicios y red; si algo falla, aborta sin emitir el marcador de éxito. La autoinstalación usa un parámetro de cmdline (`kavrion.auto=1` o `xauto=1`) y un disco `cidata` con `x-install.json`, y falla ruidosamente si falta algo o la red no responde. Los E2E automáticos no sustituyen la prueba del flujo interactivo completo en una VM real.

## 6. Medios live, empaquetado nativo y ciclo de vida

Un medio live empaqueta cargador UEFI/BIOS, kernel live, initramfs con firmware y módulos, rootfs comprimido —squashfs o erofs— y herramientas. La variante online descarga de espejos oficiales; la offline embebe repositorios o paquetes. El generador debe cubrir perfiles compatibles con archiso, modos iso/netboot/bootstrap, Secure Boot, dm-verity, SBOM y reproducibilidad. Dominan el tamaño el initramfs y el rootfs. Un kernel prestado de otra plataforma simplifica el bring-up, pero introduce dependencia de ABI y marcas ajenas en el live; el sistema instalado debe arrancar con kernel propio.

El ciclo de vida instalado incluye actualizaciones, hook de kernel, verificación de imagen, cambio de entrada, respaldo, rollback y primer arranque con red y systemd resuelto. La separación de versiones de módulos y la validación de ABI y `vermagic` evitan cargas incompatibles. La durabilidad y los cortes de energía se declaran y prueban; ext4 sin journal no ofrece garantías de journaling.

## 7. Cadena de suministro y reproducibilidad

La cadena cubre compilación y artefacto: toolchain fijada, dependencias vendorizadas, firma de repositorios y paquetes, claves de release fuera del repositorio, SBOM y checksums. Un repositorio local firmado con clave de laboratorio es un avance de laboratorio, no de producción. Secure Boot propio y TPM físico completan la cadena solo con política de recuperación y medición verificable.

La reproducibilidad bit a bit exige `SOURCE_DATE_EPOCH`, timestamps reproducibles en mksquashfs, serial y volume ID invariantes en FAT, orden determinista en tar y cpio, PE y GRUB SBAT deterministas y comparación de dos construcciones. SBOM (`pkglist`, `sbom.spdx.json`), sumas SHA-256/512 y firmas GPG/CMS/PE documentan el resultado. La firma de release, la reproducibilidad completa y la auditoría de claves siguen pendientes en Kavrion.

## 8. Comparativa de arranque, empaquetado y ciclo de vida

| Proyecto | Arranque | Empaquetado y userland | Lección |
|---|---|---|---|
| Ferrix | Etapas 0–12; A/B con respaldo | Userland propio y Debian; raíz btrfs | Rollback y pruebas por afirmación |
| Ferrite | Loader UEFI propio y vDSO | PKGBUILDs Arch; labwc/wlroots | Empaquetado estándar sin acoplar kernel |
| Rux | Kernel multiarquitectura | Ubuntu 22.04/24.04; systemd 255 | Userland estándar y LTP |
| Zinnia | Limine; drivers ELF desde initrd | Bootstrap tipo Void/xbps | Coste de módulos compartidos |
| justOS | A/B 24 MiB, SHA-256 y `BOOT.CTL` | Debian sobre JustFS; boot pack RO | Slots A/B y drivers separados |
| Asterinas | OSDK, PVH/Firecracker | AsterNixOS; self-host Nix/Cargo | OSDK y ktest reproducibles |
| Scarlet | Bundles; hipervisor SHV | Base, escritorio, Debian, Android | Personalidades aisladas |

Ferrite, Rux, justOS y Zinnia reutilizan formatos conocidos y concentran el esfuerzo en ABI y política; Ferrix, Scarlet y Asterinas desarrollan más piezas propias a cambio de mantenimiento. Actualización y rollback deben probarse.

## 9. Caso de estudio: Kavrion y X

UEFI carga `BOOTX64.EFI` (aplicación EFI PE32+). El stub obtiene GOP, mapa de memoria y RSDP, captura `LoadOptions` UTF-16LE/ASCII como cmdline, llama a `ExitBootServices` y salta al kernel con `BootInfo` validado. El kernel inicializa arquitectura, memoria, scheduler, VFS y drivers base. El initramfs oficial, freestanding y sin libc, resuelve `root=`, `root=UUID=` o `root=LABEL=` o escanea ext4, monta raíz RW y pseudo-filesystems, copia `resolv.conf`, arma `argv` con NUL y ejecuta `systemd`; systemd 262 como PID 1 llega a `multi-user.target`, tty1 y ttyS0.

La KBI (*Kavrion Boot Image*) es una imagen EFI con sección `.kavrion` que embebe `initramfs.cpio`; sustituye a la UKI de `systemd-stub` porque Kavrion es aplicación EFI y no kernel Linux. Vive en la ESP (`/boot/EFI/Linux/...efi`) y systemd-boot la arranca con `root=UUID=...`. `x kernel sync` construye y verifica la KBI antes de reemplazar el `default`, actualiza entrada y `loader.conf` (`timeout 0`, `default kavrion.conf`), conserva la anterior como respaldo y admite `--stage`; `x kernel list/info/update/rollback` gestionan versiones. La ESP es FAT32, aunque el instalado no monta `/boot` en fstab; instalador y live sí la manipulan. Riesgos: corte de energía, ESP llena, versión corrupta y downgrade.

`kavrion-kernel` provee `linux`, entra en conflicto con `linux`, `linux-lts` y `linux-zen`, e incluye kernel UEFI/KBI, initramfs, scripts, herramientas y política. Se construye con `xpkg`/`makepkg` y `tools/build-packages.sh`; el repo local `kavrion.db` va firmado con GPG (`sig_level=required`, clave de laboratorio) e históricamente reúne 11 `.xp` (6 base y 5 de escritorio). `kavrion-kernel-policy` es un TOML que xpm valida: el perfil `kavrion` evita repos Arch, exige `kernel_provider = kavrion-kernel`, módulos firmados y aviso DKMS, deniega `linux-headers` y deja firmware/api-headers como opcionales; `arch-compat` habilita repos Arch, mantiene el proveedor y bloquea kernels Linux. Las reglas bloquean kernels Arch salvo `--force`, protegen `kavrion-kernel*` y exigen proveedor; los hooks sincronizan kernel, recargan política y actualizan el índice de módulos. Es *fail-closed*: sin política válida, xpm rechaza transacciones sobre kernel, arranque o módulos. `xpm`, `xpkg` y `xpm-aur` usan workspace propio y `scripts/repo-cargo.sh`; `mkxiso` genera ISO y `xtask dist` produce fuentes con `SHA256SUMS`, sin ser release firmado.

`xinstall` arranca en tty1 con autologin root o desde shell; el modo automático exige `kavrion.auto=1` o `xauto=1` y un disco `cidata` con `x-install.json`. El configurador elige disco, wipe/dualboot, ESP, idioma, teclado, timezone, hostname, credenciales, perfil `full` o `core`, escritorio (`none`, Sway, Hyprland, Niri, KDE, GNOME), virtualización, NetworkManager y `extra_packages` (regex), y comprueba espacio: 10 GiB base + 5 `full` + 15 escritorio + 6 virtualización, ajustando `MIN_SIZE` en dualboot; 45 GiB supera `full`+Hyprland (30 de raíz y 2 de ESP). `install.sh` valida JSON, UEFI, herramientas, activos y espacio; particiona GPT (ESP FAT32, raíz ext4) o dualboot; instala con xpm en línea o desde repos de laboratorio; copia kernel, initramfs, scripts y utilidades; configura identidad, usuarios y grupos; provisiona servicios y entradas; limpia cachés; valida con `validate.sh` y solo entonces imprime `KAVRION_INSTALL_DONE`. `validate.sh` cubre montajes/UUID, paquetes, ausencia de kernels Linux, ejecutables, layout KBI/systemd-boot, identidad, locale, fstab, usuario, grupos, servicios y red.

Los E2E documentados muestran alcance y huecos. El offline histórico instaló core con ~210 paquetes (36 obligatorios) en ~46–58 s y arrancó en ~28 s; la ISO online del 2026-12-20 cerró core con 41 paquetes y core+`cowsay` con 42; `full`+Hyprland se validó en un build previo con 111 paquetes y 117 checks y no se repitió sobre esa ISO. El flujo interactivo sigue pendiente en VM real.

La ISO online se construye con `scripts/build-iso-online.sh`: compila herramientas, kernel UEFI e initramfs y ejecuta `mkxiso --allow-rootless` con el perfil `mkxiso/profile`; la salida va a `out/kavrion-online/`. No embebe `.xp` ni repo local: instala Arch/AUR en línea y copia kernel, scripts y herramientas del medio. El kernel live es Linux de Arch (`linux` + `mkinitcpio-archiso`) porque Kavrion no monta squashfs/ISO9660; el instalado arranca Kavrion. Un hook de branding escribe `os-release`, `issue` y `motd`; la instantánea aún muestra “X Linux” e `ID=xlinux`, y la política exige quitar “Linux” de cadenas visibles. Arranque GRUB UEFI + SYSLINUX BIOS, entradas “install medium” y “autoinstall” (`kavrion.auto=1 xauto=1`); ISO ~1,2 GiB. Riesgos: interacción real de xinstall, marca sin “Linux”, instalador online robusto, claves/Secure Boot/TPM/reproducibilidad, kernel live prestado, durabilidad ext4 sin journal/LUKS/btrfs y hardware real.

## Conclusiones

La cadena de arranque exige contratos explícitos entre firmware, cargador, kernel, initramfs e init y rollback probado. La UKI integra el ecosistema Linux; una imagen propia desacopla el formato a cambio de especificación, firma y utillaje. El empaquetado del kernel es política de sistema: proveedor, hooks, ABI de módulos y reglas *fail-closed* determinan qué se actualiza y cómo se recupera. Los proyectos comparados muestran combinaciones viables con costes distintos. Kavrion y X cubren la cadena con KBI, systemd-boot, xpm, política declarativa, xinstall, ISO online y validación; quedan pendientes el instalador interactivo, la marca ajena del kernel live, la firma de producción y la reproducibilidad.

---

*Serie «La frontera del núcleo»: [índice](../introduccion-y-metodo/) · anterior: [Gráficos y sesión Wayland — La frontera del núcleo — VIII](../graficos-y-wayland/) · siguiente: [Tamaños, rendimiento y validación — La frontera del núcleo — X](../tamanos-rendimiento-y-validacion/).*
