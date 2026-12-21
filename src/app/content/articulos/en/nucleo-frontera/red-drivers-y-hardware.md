---
title: "Networking, drivers and hardware — The Frontier of the Kernel — VII"
description: "Analysis of the layered network stack, TCP, DHCP, netlink, AF_UNIX, driver models, PCIe, virtio, IOMMU/DMA, testing and the Kavrion case."
keywords: ["network stack", "TCP/IP", "netlink", "AF_UNIX", "DHCP", "driver models", "IOMMU", "DMA", "PCIe", "virtio", "KMA", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 7
categories: ["Technology", "Research", "Operating systems", "Networking & drivers"]
image: "/images/blog/nucleo-frontera-7.webp"
---

# Networking, drivers and hardware — The Frontier of the Kernel — VII

## Summary

This part reviews the network stack and the driver model as boundaries between userspace and hardware: link, network, transport layers, sockets and configuration; TCP requirements; DHCP, netlink, AF_UNIX and parser validation. It compares four driver models (kernel, userspace with IOMMU, modules with their own ABI, typed device), PCIe buses, virtio, NVMe, xHCI, AHCI, ACPI/AML and TPM 2.0, DMA isolation and testing. The external comparison uses the 2026-12-18 snapshot; the Kavrion case, the 2026-12-20 cut-off.

## 1. Layered network stack

The stack separates responsibilities so that each layer validates its input and offers a stable contract to the one above. Each interface has `ifindex`, flags, queues, MAC and attributes in `sysfs`; the FIB and ARP cache connect IP with neighbors.

| Layer | Responsibility | Interface and examples |
|---|---|---|
| Link | Frames, loopback, neighbors, NIC | `lo`/`eth0`, ARP, virtio-net, e1000e, r8169; `ifindex`, flags, `uevent` |
| Network | Addressing, routes, ICMP | IPv4, ICMP, fragmentation/reassembly, FIB, netlink |
| Transport | End-to-end delivery | UDP; TCP with states, retransmission and window |
| Sockets | Contract with userspace | `AF_INET`, `AF_UNIX`, `AF_NETLINK`; `SO_*`, timeouts, `sendmsg`/`recvmsg` |
| Configuration | Address, routes and DNS | DHCP client, NetworkManager, `/etc/resolv.conf` |

Virtual and physical NICs differ in interrupts, queues and memory; loopback preserves local delivery. Monolithic kernels (Linux, BSD, Ferrite, Rux) integrate the full stack; microkernels move protocols or drivers to userspace. DragonOS prioritizes netns, `veth`, bridges and `nftables`; desktop-oriented ones prioritize sockets and DNS. Ferrite and Ferrix declare networking with HTTPS `curl`, `git clone` and `sshd`; Ferrix adds a physical NIC.

## 2. Functional requirements of TCP

The initial handshake and `send` do not constitute TCP. The observable contract includes establishment (SYN, SYN-ACK, ACK), orderly close (`FIN_WAIT_*`, `CLOSE_WAIT`, `TIME_WAIT`) and RST. The state machine coordinates sequences, cumulative ACKs, timeout retransmission (RTO) with estimated RTT, fast retransmit, out-of-order reassembly and receive buffer. The peer's window, `window scaling` and basic congestion control limit the volume in flight; `SO_SNDBUF`/`SO_RCVBUF` and timeouts expose it. `TCP_NODELAY`, keepalive, `MSG_PEEK` and `shutdown(SHUT_*)` are part of the ABI.

Errors too: ICMP unreachable reflected to the socket, timeouts, `EADDRINUSE`, `ECONNREFUSED`, `ECONNRESET` and `EPIPE`. On the server side, `bind`, `listen` and `accept`/`accept4` require correct backlog and addresses. Validation requires simulated loss, latency and reordering, concurrent connections, large transfers with SHA-256, abrupt close and `TIME_WAIT`. Ferrite integrates networking into its differential ABI suite; Rux declares AF_UNIX, netlink, binder and io_uring; DragonOS covers netns and nftables, but networking breadth does not imply a desktop.

## 3. DHCP, netlink and network configuration

DHCP obtains address, mask, gateway and DNS with discovery, offer, request and ACK. The client stores the lease and schedules renewal (T1) and rebinding (T2); the data is applied to the interface and FIB and notified to userspace. If the kernel writes the address but not the route or ARP, NetworkManager appears connected while traffic ignores the configuration. `NETLINK_ROUTE` handles dumps (`RTM_GETLINK`, `GETADDR`, `GETROUTE`), ACK/DONE, groups and link, address and route mutations used by `iproute2` and NetworkManager; it preserves the sender's `nlmsg_pid` and tolerates padding and alignment. `NETLINK_GENERIC` covers generic families; `NETLINK_KOBJECT_UEVENT` notifies changes with groups, unicast/multicast, snapshot on bind, `IFINDEX`, inventory replay (`/dev/char`, `/dev/block`) and writable `uevent` in `sysfs`.

Control and data share state: `ip link/addr`, routes and ARP mutate real structures. Initramfs copies `resolv.conf`; NetworkManager and systemd configure from userspace. Ferrite, Rux and Ferrix integrate Arch, Ubuntu and Debian userlands; all depend on netlink and `sysfs` reflecting the state.

## 4. AF_UNIX, credentials and parser security

`AF_UNIX` supports `SOCK_STREAM`, `SOCK_DGRAM` and `SOCK_SEQPACKET`, with filesystem or abstract names (`@name`). Session sockets live in `$XDG_RUNTIME_DIR` with `0700` permissions; the kernel enforces ownership and umask. `SCM_RIGHTS` transfers the real descriptor object, not a copy of flags; `dup` and socket passing preserve state. `SCM_CREDENTIALS`, `SO_PASSCRED`, `SO_PEERCRED` and `SO_PASSPIDFD` authenticate the sender in D-Bus, systemd and logind. Large-stream `sendmsg`, `shutdown` and `ioctl(SIOCOUTQ)` without `ENOTTY` complete what Wayland, D-Bus, NetworkManager, `dbus-coredump` and containers use.

Network security treats each packet as untrusted data. Parsers validate lengths, offsets, checksums, options and fragment overlaps, and bound loops and allocations. Netfilter or eBPF remain outside a minimal scope without a policy that justifies them: they expand the attack surface and require testing. TLS and GPG belong to userspace; the kernel provides sockets, time, `getrandom` and filesystem. Moving the stack to userspace trades that risk for IPC and service permissions.

## 5. Driver models and compared examples

Hardware support separates discovery (UEFI/ACPI, PCIe ECAM, virtio), resources (BAR, Memory Space, Bus Master, IRQ/MSI/MSI-X, DMA), device model (probe, `sysfs`/`uevent`, devtmpfs, power) and driver.

| Model | Mechanism | Advantage | Cost or requirement | Examples |
|---|---|---|---|---|
| In-kernel with features | Driver in kernel, optional load | Performance and direct access | A failure affects the kernel; conservative policies | Ferrite, Rux, Linux, BSD |
| Userspace with IOMMU | Handles (`IoMapping`, `Interrupt`, `Vmo`, `Channel`) to a manager; isolated driver | Isolation, restart, restricted DMA | Mandatory IOMMU, driver ABI, rings and lifecycle | Ferrix (ring 3), Redox, qunix (planned) |
| Modules with their own ABI | Signed artifact, limited symbols, controlled load | Extensibility | Version, signature and safe unload | Kavrion KMA; Zinnia ELF |
| Typed device | Types for bus, class and attributes | Fewer downcasts and class errors | Mature framework | Asterinas (`Driver<B>`) |

Ferrix takes isolation to the extreme: `devmgr` launches drivers as processes with descriptor rings in a VMO and a doorbell, not per-request IPC; `Job`s allow restarting them. It requires VT-d/SMMUv3 IOMMU and is a maturity goal. Ferrite keeps drivers in-kernel with a PCI blocklist, NVMe read-only by default until explicit authorization and GPT verification, administrative allowlist and orderly shutdown on panic. Zinnia uses ELF libraries from initrd; it documents the cost of Cargo, custom target and vtables, the reason for its C23 branch. Kavrion separates KMA from Linux and does not implement `.ko` or KABI.

## 6. Buses, devices and resources

| Bus or device | Function and requirements | Risk or maturity note |
|---|---|---|
| PCIe/ECAM | Enumeration, BAR, MSI/MSI-X | Validate ranges and overlaps |
| virtio | Block, network, 2D GPU, input, console, 9p | QEMU base; does not reproduce physical hardware |
| NVMe | Submission/completion queues, blocks, flush | Write and blocklist before real hardware |
| xHCI/HID | USB, keyboard, mouse, HID, storage | Ioctls and descriptors; PS/2 alternative |
| NIC | virtio-net, e1000e, r8169 | Interrupts, queues and SMP |
| AHCI/SATA | Disk and boot wiring | NVMe complement |
| ACPI/AML | Tables, EC, power, hotplug, shutdown | Without AML there is no battery or clean shutdown |
| TPM 2.0 | Measurement, Secure Boot, secrets | Firmware and keys; `swtpm` |
| HDA/audio | ALSA/PipeWire | Outside the first MVP |

NVMe, virtio or HID descriptors contain indices and lengths that must be validated, just like ACPI and firmware. Zinnia integrates uACPI and runs Weston/X11 on a ThinkPad E14 G7; Ferrix brings disk and network to ring 3; Nyx tackles Gen9 GPU and Wi-Fi on a real laptop; most run in QEMU or on one or two machines. Wi-Fi requires firmware, 802.11 and mac80211, outside an MVP.

## 7. DMA isolation, IOMMU and hardware security

The threat model includes kernel→hardware: without IOMMU, a faulty device or driver can write arbitrary memory. The IOMMU translates device addresses and restricts each domain; per BDF each device receives the DMA pages it needs and the kernel validates buffers and lengths. Returned descriptors are validated before mapping or freeing memory, and pins last until the transfer completes. Bring-up policies complement the base: MMIO register allowlist (Ferrix), PCI blocklist to avoid touching host disks or flash, write lock until explicit authorization (Ferrite), ACPI and firmware validation, module signing and keyring with revocation. TPM and Secure Boot cover boot, not DMA. Ferrix requires IOMMU for ring 3; Asterinas types devices in-kernel; Ferrite applies conservative policies; qunix plans Linux drivers in userspace with IOMMU; Redox assumes microkernel IPC.

## 8. Network, driver and validation testing

Evidence is organized by levels: host tests for parsers, layouts and ioctls; guest tests for syscalls and semantics; QEMU/OVMF smokes with TCG and KVM; integration with packages, network and desktop; and stress, chaos, fuzzing and formal verification. Each result indicates profile, acceleration, CPUs, RAM, timeout and log; a green without those conditions lacks probative value. Negative controls —breaking the check and seeing the test fail— validate the test.

Ferrite runs differential ABI against a Linux host, nine suites (ABI, audio, network, ext4/JBD2, USB, CUDA, SMP lockdep, parsers, Loom/Kani), `selfhost` and soak; Ferrix requires evidence per claim and verification after hundreds of QEMU cuts; Rux combines LTP (1.139/1.869), 2,706 cases, 164 Kani, 8 Loom, 4 SPIN and nightly Miri; Asterinas uses `ktest` and xfstests; Zinnia validates in QEMU and on a physical laptop. The representative matrix crosses TCG/KVM, 1/4/8 CPUs, 512 MiB/4 GiB/16 GiB, virtio-blk/NVMe, virtio-input/xHCI, virtio-net/e1000e, debug/release, hashes and screenshots.

## 9. Case study: Kavrion and X

2026-12-20 cut-off. Kavrion is a Rust framekernel with Linux x86_64 ABI, without Linux KABI, in the X distribution. In networking, the inventory covers loopback, ARP, virtio-net, e1000e and r8169; IPv4, ICMP and basic fragmentation/reassembly; UDP and TCP with SYN and data retransmission, RTO/RTT, out-of-order reassembly, peer window, minimal congestion, `TIME_WAIT` and keepalive; `AF_INET`, `AF_UNIX` and `AF_NETLINK` sockets with `SO_*` options, timeouts, `MSG_PEEK`, `sendmsg/recvmsg` and `sendmmsg`. The DHCP client covers renewal and rebinding; in QEMU user-net it uses `10.0.2.15/24`, gateway `10.0.2.2` and DNS `10.0.2.3`, and NetworkManager manages `lo` and `eth0`. The initramfs copies `resolv.conf` to the root. In the declared state of 2026-12, WAN output with HTTPS `curl` was verified in QEMU, `ip a`/`ip route`, HTTP/TCP against `10.0.2.2`, DHCP and NetworkManager; ICMP `SOCK_DGRAM`/`SOCK_RAW` was added after `ping` failed, and the code for `ping` or `traceroute` should be verified.

Netlink implements dumps, ACK/DONE and mutations for `NETLINK_ROUTE`, the core of `NETLINK_GENERIC` and `NETLINK_KOBJECT_UEVENT` with snapshot and inventory replay; FIB and ARP reflect `ip link/addr` and routes. `AF_UNIX` supports the three types, `SCM_RIGHTS` over the real `FdObject`, credentials and abstract sockets; it is used in Wayland, D-Bus, systemd, logind, NetworkManager, `dbus-coredump` and containers. The network is protected with bounded parsers and validation of checksums, options and overlaps; netfilter/eBPF remain outside the MVP and TLS/GPG stay in userspace.

In hardware, PCIe/ECAM has host tests; virtio covers block, network, 2D GPU, input, console and 9p; there is an NVMe driver/smoke, xHCI/HID with USB in evolution, AHCI/SATA for boot, Ethernet (virtio-net/e1000e/r8169), ACPI/AML for tables, EC, power and shutdown, TPM 2.0 over virtio/CRB with `swtpm`, IOMMU/VT-d with per-BDF domains in QEMU and an HDA base with host tests; Wi-Fi remains outside the MVP. KMA defines an ELF64 `ET_REL` `.kmod` with `.kma.meta` and `.kma.signature`, 64 B Ed25519 signature plus 16 B `key_id`, canonical digest, symbols with FNV-1a version, semver dependencies in topological order, refcount and quiescence; it prohibits TLS, `init`/`fini` arrays and W+X. The status is M0–M3 with tests and fixtures; rotation, fuzzing/formalization and exports remain pending.

The recorded matrix includes `dhcp-smoke`, `tcp-server-smoke`, `xpm-net-smoke`, `xpm-aur-smoke`, `tls-smoke`, `gpg-smoke`, `nvme`, `xhci`, `e1000e`, `iommu`, `aml`, `tpm`, `secureboot` and `matrix-smoke`, over TCG/KVM, 1/4/8 CPUs, 512 MiB/4 GiB/16 GiB RAM, virtio-blk/NVMe, virtio-input/xHCI, virtio-net/e1000e, virtio-gpu/headless and debug/release, with serial logs, markers, hashes and screenshots. Declared gaps: RX/TX scheduling under load and SMP; strict DMA isolation and untrusted device policy; physical NVMe/SATA, xHCI/HID, Ethernet and ACPI/EC/power hardware; Wi-Fi and Bluetooth outside the MVP; diagnostics (basic `ethtool`, `/proc/net`, `SOCK_DIAG`, remaining options); audio/HDA and real input; chaos with loss, corruption, disconnection and suspend/resume.

## 10. Limits and open agenda

Three gaps persist. Physical hardware is a minority (Ferrix, Zinnia and Nyx); Wi-Fi, audio, suspend and full USB are another order. Strict DMA isolation is declared as a direction, rarely with a failure matrix and untrusted devices. Evidence is usually a QEMU smoke; differential ABI, descriptor fuzzing and SMP chaos are missing. Modules with their own ABI require compatibility, signing and revocation; loading `.ko` would imply KABI. The agenda includes bounded real hardware with blocklist and read-only, per-device IOMMU, suspend and chaos, and standard observability.

## Conclusions

Networking and drivers concentrate observable compatibility and hardware security. Full TCP, DHCP with netlink, `AF_UNIX` with credentials and real descriptors and bounded parsers are the minimum for standard userspace. In drivers, the design oscillates between kernel with conservative policies (Ferrite), userspace with IOMMU (Ferrix), typed (Asterinas) and modules with their own ABI (Kavrion KMA). Kavrion shows a broad stack and QEMU evidence, with gaps in physical hardware, strict isolation, SMP and chaos.

---

*Series «The Frontier of the Kernel»: [index](../introduccion-y-metodo/) · previous: [Filesystems and VFS — The Frontier of the Kernel — VI](../filesystems-y-vfs/) · next: [Graphics and the Wayland session — The Frontier of the Kernel — VIII](../graficos-y-wayland/).*
