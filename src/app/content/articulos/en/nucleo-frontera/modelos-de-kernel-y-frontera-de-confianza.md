---
title: "Organization models and the trust boundary — The Frontier of the Kernel — II"
description: "Comparative study of kernel models —monolithic, microkernel, framekernel, unikernel, hybrid and userspace—, of the trusted computing base, handles with rights, object model and trade-offs."
keywords: ["kernel design", "framekernel", "microkernel", "trusted computing base", "unsafe budget", "handles and rights", "object model", "userspace ABI", "Kavrion", "Asterinas", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 2
categories: ["Technology", "Research", "Operating systems", "Kernel design"]
image: "/images/blog/nucleo-frontera-2.webp"
---

# Organization models and the trust boundary — The Frontier of the Kernel — II

## Summary

This part compares the organization models —monolithic, microkernel, framekernel, unikernel, hybrid/multi-ABI and userspace kernel— and the trust boundary that each one sets. The framekernel and its conditions, the separation between userspace ABI and KABI, the TCB and the `unsafe` budget, handles with rights, the object model and the trade-offs between performance, isolation and verifiability are detailed. External data: 2026-12-18 snapshot; Kavrion: 2026-12-20 cut-off.

## 1. Organization models

The models describe where services live and where privilege falls; they are not pure types, but they order the questions about isolation, performance and TCB.

| Model | Organization | Advantages | Costs | Examples |
|---|---|---|---|---|
| Monolithic | Services and drivers with shared space and privileges | Direct calls, performance, simple boot | Large TCB; a defective driver affects everything | Linux, BSD, Ferrite, Rux |
| Microkernel | Only IPC, scheduling and memory in kernel; drivers and FS in userspace | Isolation and restart of services | IPC cost, context switches, protocols | seL4, Redox, QNX |
| Framekernel | One address space; a framework (TCB) encapsulates `unsafe`; services in safe Rust | Performance close to monolithic, small TCB, safe APIs | API and dependency discipline; risk of growing TCB | Asterinas, Kavrion |
| Unikernel | Kernel and application in a single image | Minimal size and surface | Does not run general userspace or desktops | MirageOS, specialized apps |
| Hybrid / multi-ABI | Common core with personalities for several ABIs | Reuses objects across ABIs | Multiplied translation and testing | Scarlet, Windows NT, compatibility layers |
| Userspace kernel | The compatibility layer runs on another kernel | Isolation and portability | Dependence on the host; limited performance and hardware | gVisor, WSL1, FTL |

In the comparison, Ferrite and Rux are monolithic in Rust; Ferrix moves drivers to ring 3 with IOMMU; Asterinas and Kavrion are framekernel; Zinnia is modular with ELF drivers; Scarlet is multi-ABI with common objects; justOS is monolithic with its own FS and GUI; Redox is microkernel; FTL separates the Linux layer in userspace. The family does not by itself determine isolation or verifiability.

## 2. Framekernel: minimal framework and safe services

The framekernel seeks the balance between monolithic and microkernel: a single address space avoids the cost of IPC on hot paths —syscalls, page faults, network, VFS— and a framework concentrates the intrinsically unsafe operations that form the TCB: page tables, CPU entry and exit, context switching, interrupts, MMIO, DMA, low-level synchronization and copy from and to user. Services (VFS, drivers, network, scheduling) use safe Rust on the framework's APIs.

It depends on four conditions: soundness (safe APIs must not allow undefined behavior from safe code), expressiveness (they must suffice for real drivers and services without escaping the framework), minimalism (nothing in the TCB if it can live outside) and efficiency (without unnecessary copies or indirections). The main risk is the growth of the TCB for convenience or leakage of internal types; it is controlled with allowlists, `#![forbid(unsafe_code)]`, `// SAFETY:` contracts and formal verification. If a service needs a raw pointer or `unsafe`, either the framework is not expressive or the service is misplaced.

Asterinas is the public reference: its OSTD framework concentrates `unsafe` and accounts for around 14 % of the code (ATC'25 article collected in the snapshot), with services and drivers in safe Rust, more than 240 syscalls, four architectures, 250k+ lines and OSDK/ktest tools.

## 3. Userspace ABI, KABI and compatibility strategies

The userspace ABI is the contract for executing binaries: syscall numbers, calling convention, structures, `errno`, flags, ioctls, `/proc`, `/sys`, netlink, ELF, signals and futex. Linux's internal KABI —structures, exported symbols and `.ko` modules— is unstable and must not be emulated. A kernel can reimplement that ABI without Linux code and it is checked by executing real programs: glibc, systemd, NetworkManager, Mesa and compositors.

| Strategy | Mechanism | Examples | Risk |
|---|---|---|---|
| Direct reimplementation of syscalls | Native Linux interface on own objects | Kavrion, Ferrite, Rux, Asterinas | Broad surface; subtle semantics |
| Translation to native objects | Each Linux syscall is translated to own primitives | justOS, Scarlet | Double mental model; flags and errors |
| Personality layer | ABI module separate from the core | Scarlet (`abi-*`) | More tests per ABI; limits between layers |
| ABI as generated specification | Tables derived from Linux headers or sources and differential tests | rukernel (design) | Dependence on the source; incomplete verification |
| Own libc and ports | Own userland | Ferrix (`ferrousli`), Redox (`relibc`) | Does not run existing binaries without further work |

The error policy is part of the contract: `-ENOSYS` for what is not implemented, never a false success; a correct stub has sufficient and tested semantics, and a dangerous approximation returns plausible values without real behavior. Each deliberate divergence from Linux is recorded with reason, impact, affected tests and date. `uname` or the version are not falsified to calm userspace checks; if one requires a version, the exception is documented. Loading `.ko` or DKMS through a LinuxKPI is the KABI "for later" antipattern. Multi-ABI does not imply KABI: Scarlet shares objects across native ABI, partial Linux, Android and xv6 with personality layers.

## 4. Trusted computing base and unsafe budget

The TCB must include only what is indispensable for security: page tables and TLB; context switching and interrupt entry and exit; low-level synchronization (spinlocks, atomics, barriers); MMIO and DMA; copy from and to user with validation; module loading and signature verification; early boot and handover to `init`. VFS, network, protocol drivers, scheduling policy, syscalls and high-level security can and should remain outside. The framekernel makes that division operational.

The `unsafe` budget is demonstrated with mechanisms: `#![forbid(unsafe_code)]` outside an audited list, machine gates that fail if `unsafe` appears elsewhere, measurement of `unsafe` lines over the total and `// SAFETY:` contracts. Cultural discipline needs mechanical gates in order not to erode. Rux declares 4.427 lines of `unsafe` out of 382.803 (1,16 %), in 21 audited files, 412 files with `#![forbid(unsafe_code)]`, 164 Kani tests, Loom/SPIN models, nightly Miri and 38 recorded divergences. Ferrix assigns rings and roles to files, prohibits `#[path]` and `#[cfg(target_arch)]` outside `arch/`, limits MMIO with an allowlist and moves pure logic to `src/lib/` for fuzz, Miri and Loom. Ferrite combines nine suites (differential ABI, audio, network, ext4/JBD2, USB, CUDA, SMP lockdep, parsers, Loom/Kani) in ~60k lines of `#![no_std]` x86_64 kernel, UEFI loader and vDSO. Asterinas places ~14 % of the code in OSTD; vibeOS keeps 739 KiB of kernel and 10,8 MiB of image without third-party crates.

Formal verification is prioritized where a failure is catastrophic and difficult to reproduce: futex, priority-inheritance mutex, page tables, timers and allocators, not the whole kernel. Evidence also covers observable behavior: differential ABI, guest suites, negative controls and soak. Zinnia warns that less `unsafe` does not equal security: synchronization, scheduler, virtual memory and DMA remain delicate; its move to C23 (2026-10-21) also documented the friction of Cargo and rustc with shared modules and custom targets.

## 5. Handles, rights and object model

The handle-with-rights object model replaces global pointers with bounded and checkable references. Each object is referenced through a handle validated in a per-process table; each operation verifies rights at use; `fork` and `exec` define what is shared and what is closed; rights are delegated, not escalated.

| Object | Content | Typical rights |
|---|---|---|
| `Process` | Address space, handles, credentials | `SIGNAL`, `WAIT`, `VM`, `SPAWN` |
| `Thread` | Context, stack, TLS | `SIGNAL`, `JOIN` |
| `VmObject` | Pages, mapping flags | `READ`, `WRITE`, `EXEC`, `MAP` |
| `Channel` | Message queue and handles | `SEND`, `RECV`, `CLOSE` |
| `File` | Inode, offset, flags | `READ`, `WRITE`, `SEEK`, `IOCTL` |
| `Socket` | Protocol, queues | `CONNECT`, `BIND`, `SEND`, `RECV` |
| `Device` | Bus, resources, IRQ | `MMIO`, `DMA`, `IRQ` |
| `Secret` | Key or store | `USE`, `ROTATE` |

Ferrix defines nine native objects (`Vmo`, `AddressSpace`, `Channel`, `Port`, `Interrupt`, `IoMapping`, `Task`, `Process`, `Job`) for ring 3 drivers: `devmgr` launches the driver in a process with an `IoMapping` per BAR, `Interrupt` linked to a `Port`, `Vmo` for DMA with an IOMMU domain and `Channel` to the kernel; the data path uses descriptor rings in a shared `Vmo` and a doorbell, and a `Job` makes it possible to kill and restart a hung driver. IOMMU is not optional in that model. Scarlet uses handles with rights and common objects across personalities; vibeOS, handles with rights and its own compositor; Ferrite and Rux, POSIX descriptors; Zinnia, POSIX fds with ELF modules; justOS, its own fds.

At the ABI boundary, Ferrite, Scarlet and Rux type the UAPI: structures with strong types instead of magic `usize`, `#[repr(C)]` with size, offset and alignment tests, a single conversion from internal `errno` to `-errno`, and a clean C boundary for modules without Rust types, `Result`, traits or internal allocators. Spreading numbers and layouts through the code produces silent divergences with glibc or systemd.

## 6. Trade-offs between performance, isolation and verifiability

Each model assigns different costs. The monolithic one obtains performance through direct calls and simple boot, with a large TCB and the effect of a defective driver on the whole kernel. The microkernel gains isolation and restart of services in exchange for IPC, context switches and protocols; without an IPC budget, performance degrades. The framekernel seeks performance close to monolithic with a bounded TCB, subject to the soundness and expressiveness of the framework and to the TCB not growing. The unikernel reduces the surface at the price of not running general userspace. The hybrid multi-ABI reuses objects and isolates personalities, but multiplies translation and testing. The userspace kernel offers isolation and portability, with dependence on the host and limits on performance and hardware; FTL, WSL1 and Trames are not bare-metal kernels.

Drivers concentrate the trade-off. Ferrite and Rux integrate them in the kernel; Ferrix isolates them in ring 3 with IOMMU and requires ABI, lifecycle and restart policies; Asterinas uses a typed device model (`Driver<B>`, `ClassDevice<C>`, `Attr<D>`); Zinnia loads shared ELF modules and pays for that flexibility in tooling and large stacks. Verification is another dimension: Rux combines monolithic with formal verification, and a small TCB does not exempt from semantic ABI, concurrency or performance tests.

## 7. Case study: Kavrion and X

Kavrion, with the X distribution, adopts an adapted framekernel (cut-off 2026-12-20). It places the TCB in `kernel-core` and `arch/x86_64`: MMU and paging, IRQ, DMA, context, low-level synchronization, MMIO, CPU primitives, timers, KMA loader and user copies (`user_space`). It is the only place with `unsafe`, with `// SAFETY:` blocks and safe APIs around it. Syscalls, processes, VFS and filesystems, network, drivers, DRM, scheduling and security use safe Rust; `libs/*` (`ext4-ro`, `free-list-alloc`) are pure libraries with host tests; KMA is its own module ABI.

The hard rules seek to prevent erosion of the framework: Rust 2024, toolchain pinned at 1.100.0, `no_std` + `alloc`, zero external crates in the kernel except the vendored UEFI stub with `uefi = "=0.42.0"`, prohibition of `unwrap()`, `expect()` and `todo!()`/`unimplemented!()` macros outside tests, typed errors (`Result`, `NotSupported`), limits of 600 lines per file (soft) and 800 (hard), and `unsafe` only in the TCB with bounded debt in loader, copies and init of `kernel/src`. Logic of a specific compositor (Hyprland, wlroots) is prohibited in the kernel or base image.

The workspace has 14 members and a DAG verified with `cargo metadata`: only `kernel` composes services; `kernel-abi` and `kernel-boot` depend on nothing; `kernel-core` depends on both; `kernel-fs`, `kernel-net` and `kernel-drivers` on abi and core; `kernel-gfx` and `kernel-libs` depend on nothing; `kernel-user` on abi; no library depends on the kernel or on hardware.

The object model distinguishes eight types with rights (`Process`, `Thread`, `VmObject`, `Channel`, `File`, `Socket`, `Device`, `Secret`), but the Linux ABI uses POSIX descriptors and per-process tables; the design guides KMA, shared memory and an eventual driver isolation. Boundaries: user copies with `EFAULT` and recoverable faults; IOMMU/VT-d by BDF and descriptor validation, with strict DMA isolation evolving; bounded parsers; ACPI and checksums; KMA with Ed25519 signature, version and limited symbols. Limits: drivers in kernel with KMA, ring 3 in the long term, historical UP focus and SMP evolving, and only mount and UTS namespaces (the rest, `EINVAL` or `ENOSYS`).

Kavrion combines a separate TCB, broad Linux ABI and generic Wayland smoke; Asterinas has DRM and a more mature device model but Wayland open (issue #4070; dma-buf/PRIME PR #4518). Rux and Ferrite have more developed budgets and suites; Ferrix isolates drivers in ring 3 and Zinnia runs Wayland and X11 on real hardware.

## Conclusions

The model sets where privilege is concentrated and with it the TCB and the communication cost. The framekernel balances one address space, a framework with bounded `unsafe` and safe services, conditioned on the soundness and expressiveness of its APIs, on minimalism and on gates against TCB growth. Userspace ABI and KABI are distinct problems; Linux compatibility and multi-ABI do not require loading Linux modules. Handles with rights, typed UAPI and the recording of divergences reduce classes of errors, but do not replace verification of semantics, concurrency and performance. The comparative evidence shows that no model eliminates failures by itself; decisions are validated with measurements.

---

*Series «The Frontier of the Kernel»: [index](../introduccion-y-metodo/) · previous: [Kernel design: analysis framework and method — The Frontier of the Kernel — I](../introduccion-y-metodo/) · next: [ABI, syscalls and compatibility — The Frontier of the Kernel — III](../abi-syscalls-y-compatibilidad/).*
