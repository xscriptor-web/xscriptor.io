---
title: "Redes, drivers y hardware — La frontera del núcleo — VII"
description: "Análisis de la pila de red por capas, TCP, DHCP, netlink, AF_UNIX, los modelos de drivers, PCIe, virtio, IOMMU/DMA, pruebas y el caso Kavrion."
keywords: ["pila de red", "TCP/IP", "netlink", "AF_UNIX", "DHCP", "modelos de drivers", "IOMMU", "DMA", "PCIe", "virtio", "KMA", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 7
categories: ["Tecnología", "Investigación", "Sistemas operativos", "Red y drivers"]
image: "/images/blog/nucleo-frontera-7.webp"
---

# Redes, drivers y hardware — La frontera del núcleo — VII

## Resumen

Esta parte revisa la pila de red y el modelo de drivers como fronteras entre userspace y hardware: capas de enlace, red, transporte, sockets y configuración; requisitos de TCP; DHCP, netlink, AF_UNIX y validación de parsers. Compara cuatro modelos de driver (kernel, userspace con IOMMU, módulos con ABI propia, dispositivo tipado), buses PCIe, virtio, NVMe, xHCI, AHCI, ACPI/AML y TPM 2.0, aislamiento DMA y pruebas. La comparación externa usa la instantánea del 2026-12-18; el caso Kavrion, el corte del 2026-12-20.

## 1. Pila de red por capas

La pila separa responsabilidades para que cada capa valide su entrada y ofrezca un contrato estable a la superior. Cada interfaz tiene `ifindex`, flags, colas, MAC y atributos en `sysfs`; la FIB y la caché ARP conectan IP con vecinos.

| Capa | Responsabilidad | Interfaz y ejemplos |
|---|---|---|
| Enlace | Tramas, loopback, vecinos, NIC | `lo`/`eth0`, ARP, virtio-net, e1000e, r8169; `ifindex`, flags, `uevent` |
| Red | Direccionamiento, rutas, ICMP | IPv4, ICMP, fragmentación/reensamblado, FIB, netlink |
| Transporte | Entrega extremo a extremo | UDP; TCP con estados, retransmisión y ventana |
| Sockets | Contrato con userspace | `AF_INET`, `AF_UNIX`, `AF_NETLINK`; `SO_*`, timeouts, `sendmsg`/`recvmsg` |
| Configuración | Dirección, rutas y DNS | DHCP cliente, NetworkManager, `/etc/resolv.conf` |

NIC virtual y física difieren en interrupciones, colas y memoria; loopback conserva entrega local. Los monolíticos (Linux, BSD, Ferrite, Rux) integran la pila completa; los microkernels trasladan protocolos o drivers a userspace. DragonOS prioriza netns, `veth`, puentes y `nftables`; los de escritorio, sockets y DNS. Ferrite y Ferrix declaran red con `curl` HTTPS, `git clone` y `sshd`; Ferrix añade NIC física.

## 2. Requisitos funcionales de TCP

El saludo inicial y `send` no constituyen TCP. El contrato observable incluye establecimiento (SYN, SYN-ACK, ACK), cierre ordenado (`FIN_WAIT_*`, `CLOSE_WAIT`, `TIME_WAIT`) y RST. La máquina de estados coordina secuencias, ACKs acumulativos, retransmisión por timeout (RTO) con RTT estimado, fast retransmit, reensamblado fuera de orden y buffer de recepción. La ventana del peer, `window scaling` y un control de congestión básico limitan el volumen en vuelo; `SO_SNDBUF`/`SO_RCVBUF` y timeouts lo exponen. `TCP_NODELAY`, keepalive, `MSG_PEEK` y `shutdown(SHUT_*)` son parte de la ABI.

Los errores también: ICMP unreachable reflejado al socket, timeouts, `EADDRINUSE`, `ECONNREFUSED`, `ECONNRESET` y `EPIPE`. En servidor, `bind`, `listen` y `accept`/`accept4` exigen backlog y direcciones correctas. La validación requiere pérdida, latencia y reordenamiento simulados, conexiones concurrentes, transferencias grandes con SHA-256, cierre abrupto y `TIME_WAIT`. Ferrite integra red en su suite ABI diferencial; Rux declara AF_UNIX, netlink, binder e io_uring; DragonOS cubre netns y nftables, pero la amplitud de red no implica escritorio.

## 3. DHCP, netlink y configuración de red

DHCP obtiene dirección, máscara, puerta de enlace y DNS con descubrimiento, oferta, petición y ACK. El cliente guarda el lease y programa renovación (T1) y rebinding (T2); los datos se aplican a interfaz y FIB y se notifican a userspace. Si el kernel escribe la dirección pero no la ruta o ARP, NetworkManager aparenta conexión mientras el tráfico ignora la configuración. `NETLINK_ROUTE` atiende volcados (`RTM_GETLINK`, `GETADDR`, `GETROUTE`), ACK/DONE, grupos y mutaciones de enlace, dirección y ruta que usan `iproute2` y NetworkManager; conserva el `nlmsg_pid` del emisor y tolera padding y alineación. `NETLINK_GENERIC` cubre familias genéricas; `NETLINK_KOBJECT_UEVENT` notifica cambios con grupos, unicast/multicast, snapshot al enlazar, `IFINDEX`, repetición de inventario (`/dev/char`, `/dev/block`) y `uevent` escribible en `sysfs`.

Control y datos comparten estado: `ip link/addr`, rutas y ARP mutan estructuras reales. Los initramfs copian `resolv.conf`; NetworkManager y systemd configuran desde userspace. Ferrite, Rux y Ferrix integran userlands Arch, Ubuntu y Debian; todos dependen de que netlink y `sysfs` reflejen el estado.

## 4. AF_UNIX, credenciales y seguridad de los parsers

`AF_UNIX` soporta `SOCK_STREAM`, `SOCK_DGRAM` y `SOCK_SEQPACKET`, con nombres en filesystem o abstractos (`@nombre`). Los sockets de sesión viven en `$XDG_RUNTIME_DIR` con permisos `0700`; el kernel aplica ownership y umask. `SCM_RIGHTS` transfiere el objeto real del descriptor, no una copia de banderas; `dup` y el paso por socket conservan el estado. `SCM_CREDENTIALS`, `SO_PASSCRED`, `SO_PEERCRED` y `SO_PASSPIDFD` autentican al emisor en D-Bus, systemd y logind. `sendmsg` de flujos grandes, `shutdown` e `ioctl(SIOCOUTQ)` sin `ENOTTY` completan lo que usan Wayland, D-Bus, NetworkManager, `dbus-coredump` y contenedores.

La seguridad de red trata cada paquete como dato no confiable. Los parsers validan longitudes, offsets, checksums, opciones y solapamientos de fragmentos, y acotan bucles y asignaciones. Netfilter o eBPF quedan fuera de un alcance mínimo sin política que los justifique: amplían superficie y exigen pruebas. TLS y GPG pertenecen a userspace; el kernel aporta sockets, tiempo, `getrandom` y filesystem. Mover la pila a userspace cambia ese riesgo por IPC y permisos de servicio.

## 5. Modelos de drivers y ejemplos comparados

El soporte de hardware separa descubrimiento (UEFI/ACPI, PCIe ECAM, virtio), recursos (BAR, Memory Space, Bus Master, IRQ/MSI/MSI-X, DMA), modelo de dispositivo (probe, `sysfs`/`uevent`, devtmpfs, energía) y driver.

| Modelo | Mecanismo | Ventaja | Coste o requisito | Ejemplos |
|---|---|---|---|---|
| En kernel con features | Driver en kernel, carga opcional | Rendimiento y acceso directo | Un fallo afecta al kernel; políticas conservadoras | Ferrite, Rux, Linux, BSD |
| Userspace con IOMMU | Handles (`IoMapping`, `Interrupt`, `Vmo`, `Channel`) a un gestor; driver aislado | Aislamiento, reinicio, DMA restringido | IOMMU obligatoria, ABI de drivers, anillos y ciclo de vida | Ferrix (ring 3), Redox, qunix (planificado) |
| Módulos con ABI propia | Artefacto firmado, símbolos limitados, carga controlada | Extensibilidad | Versión, firma y descarga segura | Kavrion KMA; ELF de Zinnia |
| Dispositivo tipado | Tipos para bus, clase y atributos | Menos downcasts y errores de clase | Marco maduro | Asterinas (`Driver<B>`) |

Ferrix lleva el aislamiento al extremo: `devmgr` lanza drivers como procesos con anillos de descriptores en un VMO y puerta de campana, no IPC por petición; los `Job` permiten reiniciarlos. Exige IOMMU VT-d/SMMUv3 y es objetivo de madurez. Ferrite mantiene drivers en kernel con blocklist PCI, NVMe en solo lectura por defecto hasta autorización explícita y verificación de GPT, allowlist administrativa y apagado ordenado ante pánico. Zinnia usa librerías ELF desde initrd; documenta el coste de Cargo, target propio y vtables, motivo de su rama C23. Kavrion separa KMA de Linux y no implementa `.ko` ni KABI.

## 6. Buses, dispositivos y recursos

| Bus o dispositivo | Función y requisitos | Nota de riesgo o madurez |
|---|---|---|
| PCIe/ECAM | Enumeración, BAR, MSI/MSI-X | Validar rangos y solapamientos |
| virtio | Bloque, red, GPU 2D, input, consola, 9p | Base QEMU; no reproduce hardware físico |
| NVMe | Colas de envío/completado, bloques, flush | Escritura y blocklist antes de hardware real |
| xHCI/HID | USB, teclado, ratón, HID, almacenamiento | Ioctls y descriptores; PS/2 alternativo |
| NIC | virtio-net, e1000e, r8169 | Interrupciones, colas y SMP |
| AHCI/SATA | Disco y cableado de arranque | Complemento de NVMe |
| ACPI/AML | Tablas, EC, energía, hotplug, apagado | Sin AML no hay batería ni apagado limpio |
| TPM 2.0 | Medición, Secure Boot, secretos | Firmware y claves; `swtpm` |
| HDA/audio | ALSA/PipeWire | Fuera del primer MVP |

Los descriptores de NVMe, virtio o HID contienen índices y longitudes que deben validarse, igual que ACPI y el firmware. Zinnia integra uACPI y ejecuta Weston/X11 en un ThinkPad E14 G7; Ferrix lleva disco y red a ring 3; Nyx afronta GPU Gen9 y Wi-Fi en un portátil real; la mayoría se mueve en QEMU o en una o dos máquinas. Wi-Fi exige firmware, 802.11 y mac80211, fuera de un MVP.

## 7. Aislamiento DMA, IOMMU y seguridad de hardware

El modelo de amenazas incluye kernel→hardware: sin IOMMU, un dispositivo o driver defectuoso puede escribir memoria arbitraria. La IOMMU traduce direcciones de dispositivo y limita cada dominio; por BDF cada dispositivo recibe las páginas DMA que necesita y el kernel valida buffers y longitudes. Los descriptores devueltos se validan antes de mapear o liberar memoria, y los pins duran hasta completar la transferencia. Las políticas de bring-up complementan la base: allowlist de registros MMIO (Ferrix), blocklist PCI para no tocar discos ni flash del anfitrión, bloqueo de escritura hasta autorización explícita (Ferrite), validación de ACPI y firmware, firma de módulos y keyring con revocación. TPM y Secure Boot cubren el arranque, no el DMA. Ferrix exige IOMMU para ring 3; Asterinas tipa dispositivos en kernel; Ferrite aplica políticas conservadoras; qunix planifica drivers Linux en userspace con IOMMU; Redox asume el IPC de microkernel.

## 8. Pruebas de red, drivers y validación

La evidencia se organiza por niveles: tests de host para parsers, layouts e ioctls; invitado para syscalls y semántica; smokes QEMU/OVMF con TCG y KVM; integración con paquetes, red y escritorio; y estrés, caos, fuzzing y verificación formal. Cada resultado indica perfil, aceleración, CPUs, RAM, timeout y log; un verde sin esas condiciones carece de valor probatorio. Los controles negativos —romper la comprobación y ver que el test falla— validan la prueba.

Ferrite ejecuta ABI diferencial contra Linux anfitrión, nueve suites (ABI, audio, red, ext4/JBD2, USB, CUDA, lockdep SMP, parsers, Loom/Kani), `selfhost` y soak; Ferrix exige evidencia por afirmación y verificación tras cientos de cortes QEMU; Rux combina LTP (1.139/1.869), 2.706 casos, 164 Kani, 8 Loom, 4 SPIN y Miri nocturno; Asterinas usa `ktest` y xfstests; Zinnia valida en QEMU y portátil físico. La matriz representativa cruza TCG/KVM, 1/4/8 CPUs, 512 MiB/4 GiB/16 GiB, virtio-blk/NVMe, virtio-input/xHCI, virtio-net/e1000e, debug/release, hashes y capturas.

## 9. Caso de estudio: Kavrion y X

Corte 2026-12-20. Kavrion es un framekernel Rust con ABI Linux x86_64, sin KABI Linux, en la distribución X. En red, el inventario abarca loopback, ARP, virtio-net, e1000e y r8169; IPv4, ICMP y fragmentación/reensamblado básico; UDP y TCP con retransmisión de SYN y datos, RTO/RTT, reensamblado fuera de orden, ventana del peer, congestión mínima, `TIME_WAIT` y keepalive; sockets `AF_INET`, `AF_UNIX` y `AF_NETLINK` con opciones `SO_*`, timeouts, `MSG_PEEK`, `sendmsg/recvmsg` y `sendmmsg`. El cliente DHCP cubre renovación y rebinding; en QEMU user-net usa `10.0.2.15/24`, puerta de enlace `10.0.2.2` y DNS `10.0.2.3`, y NetworkManager gestiona `lo` y `eth0`. El initramfs copia `resolv.conf` a la raíz. En el estado declarado de 2026-12 se verificó salida WAN con `curl` HTTPS en QEMU, `ip a`/`ip route`, HTTP/TCP contra `10.0.2.2`, DHCP y NetworkManager; ICMP `SOCK_DGRAM`/`SOCK_RAW` se incorporó tras fallar `ping`, y conviene verificar el código para `ping` o `traceroute`.

Netlink implementa volcados, ACK/DONE y mutaciones de `NETLINK_ROUTE`, el núcleo de `NETLINK_GENERIC` y `NETLINK_KOBJECT_UEVENT` con snapshot y replay de inventario; FIB y ARP reflejan `ip link/addr` y rutas. `AF_UNIX` soporta los tres tipos, `SCM_RIGHTS` sobre el `FdObject` real, credenciales y sockets abstractos; se usa en Wayland, D-Bus, systemd, logind, NetworkManager, `dbus-coredump` y contenedores. La red se protege con parsers acotados y validación de checksums, opciones y solapamientos; netfilter/eBPF quedan fuera del MVP y TLS/GPG siguen en userspace.

En hardware, PCIe/ECAM tiene tests de host; virtio cubre bloque, red, GPU 2D, input, consola y 9p; hay driver/smoke de NVMe, xHCI/HID con USB en evolución, AHCI/SATA para arranque, Ethernet (virtio-net/e1000e/r8169), ACPI/AML para tablas, EC, energía y apagado, TPM 2.0 sobre virtio/CRB con `swtpm`, IOMMU/VT-d con dominios por BDF en QEMU y base HDA con pruebas de host; Wi-Fi queda fuera del MVP. KMA define un `.kmod` ELF64 `ET_REL` con `.kma.meta` y `.kma.signature`, firma Ed25519 de 64 B más `key_id` de 16 B, digest canónico, símbolos con versión FNV-1a, dependencias semver en orden topológico, refcount y quiescencia; prohíbe TLS, arrays `init`/`fini` y W+X. El estado es M0–M3 con tests y fixtures; rotación, fuzzing/formalización y exports siguen pendientes.

La matriz registrada incluye `dhcp-smoke`, `tcp-server-smoke`, `xpm-net-smoke`, `xpm-aur-smoke`, `tls-smoke`, `gpg-smoke`, `nvme`, `xhci`, `e1000e`, `iommu`, `aml`, `tpm`, `secureboot` y `matrix-smoke`, sobre TCG/KVM, 1/4/8 CPUs, 512 MiB/4 GiB/16 GiB de RAM, virtio-blk/NVMe, virtio-input/xHCI, virtio-net/e1000e, virtio-gpu/headless y debug/release, con logs de serie, marcadores, hashes y capturas. Huecos declarados: planificación RX/TX bajo carga y SMP; aislamiento DMA estricto y política de dispositivos no confiables; hardware físico NVMe/SATA, xHCI/HID, Ethernet y ACPI/EC/energía; Wi-Fi y Bluetooth fuera del MVP; diagnóstico (`ethtool` básico, `/proc/net`, `SOCK_DIAG`, opciones restantes); audio/HDA y entrada real; caos con pérdida, corrupción, desconexión y suspensión/reanudación.

## 10. Límites y agenda abierta

Persisten tres brechas. El hardware físico es minoritario (Ferrix, Zinnia y Nyx); Wi-Fi, audio, suspensión y USB completo son otro orden. El aislamiento DMA estricto se declara como dirección, rara vez con matriz de fallos y dispositivos no confiables. La evidencia suele ser un smoke QEMU; faltan ABI diferencial, fuzzing de descriptores y caos SMP. Los módulos con ABI propia exigen compatibilidad, firma y revocación; cargar `.ko` implicaría KABI. La agenda incluye hardware real acotado con blocklist y solo lectura, IOMMU por dispositivo, suspensión y caos, y observabilidad estándar.

## Conclusiones

Red y drivers concentran compatibilidad observable y seguridad de hardware. TCP completo, DHCP con netlink, `AF_UNIX` con credenciales y descriptores reales y parsers acotados son el mínimo para userspace estándar. En drivers, el diseño oscila entre kernel con políticas conservadoras (Ferrite), userspace con IOMMU (Ferrix), tipado (Asterinas) y módulos con ABI propia (Kavrion KMA). Kavrion muestra una pila amplia y evidencia QEMU, con huecos en hardware físico, aislamiento estricto, SMP y caos.

---

*Serie «La frontera del núcleo»: [índice](../introduccion-y-metodo/) · anterior: [Sistemas de archivos y VFS — La frontera del núcleo — VI](../filesystems-y-vfs/) · siguiente: [Gráficos y sesión Wayland — La frontera del núcleo — VIII](../graficos-y-wayland/).*
