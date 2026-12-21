---
title: "Security and isolation — The Frontier of the Kernel — V"
description: "Review of the threat model and trust boundaries in kernels: TCB and unsafe budget, memory protections, access control, IOMMU, verification and the Kavrion case."
keywords: ["kernel security", "threat model", "trusted computing base", "framekernel", "unsafe in Rust", "W^X", "SMEP SMAP UMIP", "seccomp BPF", "capabilities", "IOMMU", "Secure Boot TPM2", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 5
categories: ["Technology", "Research", "Operating systems", "Security"]
image: "/images/blog/nucleo-frontera-5.webp"
---

# Security and isolation — The Frontier of the Kernel — V

## Summary

This part reviews kernel security as a problem of boundaries: userspace → kernel, kernel → hardware, network → kernel, firmware, build chain and modules. The trusted computing base and the `unsafe` budget (monolithic, microkernel, *framekernel*), memory protections, access control with capabilities, seccomp BPF and namespaces, isolation with IOMMU, Secure Boot and TPM2, and verification with Kani, Loom, SPIN, Miri, CBMC and fuzzing are examined. Ferrix, Asterinas, Ferrite, Rux, Scarlet and other projects are compared (2026-12-18 snapshot), with a bounded case study on Kavrion (2026-12-20 cut-off).

## 1. Threat model and trust boundaries

Security is evaluated by the recognized boundaries and the controls applied at each one. The main one is userspace → kernel: pointers, lengths, descriptors, ABI structures and network or device data come from untrusted contexts. Five boundaries that are often left out of the analysis are added: kernel → hardware via DMA, network → kernel in parsers, firmware → kernel, build → artifact and modules → kernel.

| Boundary | Trust | Minimum control |
|---|---|---|
| userspace → kernel | untrusted | validate pointers/lengths, safe copies, `EFAULT`, fault recovery |
| kernel → hardware (DMA) | untrusted | IOMMU, validate descriptors, register allowlist |
| network → kernel | untrusted | bounded parsers, validated lengths and offsets, fuzzing |
| firmware → kernel | semi-trusted | validate ACPI, tables, ranges and checksums |
| build → artifact | trusted if signed | pinned toolchain, vendoring, SBOM, signatures, reproducibility |
| modules → kernel | limited trust | versioned own ABI, signatures, least privilege, reduced symbols |

The userspace → kernel boundary is formed by hundreds of syscalls, ioctls, `/proc`, `/sys`, netlink and sockets, each one a parser of untrusted data. Without IOMMU a faulty device writes arbitrary memory; firmware is semi-trusted (memory map, ACPI, RSDP) and is validated; the build chain is only trusted with a pinned toolchain and signed artifacts; modules require a versioned ABI, signature and reduced symbols.

## 2. Trusted computing base and `unsafe` budget

The trusted computing base (TCB) is the code whose failure compromises the whole system: page tables and TLB, context switch, interrupts, low-level synchronization, MMIO and DMA, validated copy from and to userspace, module loading and signing, and early boot up to `init`. Everything else —VFS, networking, protocol drivers, scheduling, syscalls and high-level security— can remain outside.

The monolithic model (Linux, BSD, Ferrite, Rux) shares space and privileges, achieves direct calls and pays with a large TCB. The microkernel (seL4, Redox, QNX) leaves only IPC, scheduling and memory in the kernel, with drivers and filesystems in isolated processes and more context switches. The *framekernel* (Asterinas, Kavrion) maintains a single address space, concentrates `unsafe` in a framework with safe APIs and writes services in safe Rust; it demands a sound framework (no *undefined behavior* from safe code), expressive, minimalist and efficient, and fails when a service needs a raw pointer or `unsafe`.

| Project | TCB and `unsafe` budget | Control |
|---|---|---|
| Ferrix | rings and roles; MMIO allowlist | crate layers, `Driver`/`Resources`, `register_map!` |
| Ferrite | no formal division | lockdep; ABI, parser, Loom/Kani suites |
| Rux | 21 files; 1,16 % of `unsafe` lines | `forbid(unsafe_code)` in 412 files and machine gate |
| Zinnia | minimal `unsafe` with shared modules | warning about concurrency, VM, DMA and vtables |
| Asterinas | OSTD, ~14 % of the code (ATC'25) | safe APIs, `uaccess`, OSDK, xfstests |
| Kavrion | `unsafe` only in `kernel-core` and `arch/x86_64` | DAG, `// SAFETY:`, limits 600/800 |

The audit combines cultural rules (`forbid(unsafe_code)`, file lists, `// SAFETY:`) and mechanical gates that fail if `unsafe` appears outside the list. Ferrix prohibits `#[path]` and `#[cfg(target_arch)]` outside `arch/` and limits MMIO with a per-file budget. Zinnia warns that less `unsafe` does not equate to more security (synchronization, memory and DMA remain delicate) and documented frictions with `dyn Trait`/vtables for VFS/DRM. The safe ABI relies on `copy_from_user`/`copy_to_user` with range, overflow and recovery validation, wrapped in typed APIs.

## 3. Memory protections and fault recovery

W^X governs in kernel and userspace: a page is not writable and executable at the same time, except for a JIT that changes the permission on private anonymous memory (`libffi`, `ctypes`). The direct map is not executable; the kernel text is RO/X and data is RO/NX. SMEP, SMAP, UMIP and NX prevent the kernel from executing or reading user memory outside the copy routines, and guard pages separate stacks and critical mappings.

A fault in a copy returns `-EFAULT` and never brings down the kernel. Allocations on kernel paths are fallible; refcounts and pins of page cache, shared `mmap` and DMA must be exact; per-process and per-object limits prevent global exhaustion. KASLR and ASLR only count if they are active and verified in the current code. Ferrix documents a *higher-half* VM with W^X, Rux 16 KiB stacks with a guard page and OchraOS KASLR/W^X as goals. KPTI and Spectre/Meltdown remain outside Kavrion's MVP and are declared a limit.

## 4. Access control: credentials, capabilities and sandbox

The classic model assigns credentials (UID, GID, supplementary groups) and capabilities that divide root's privilege. Permissions are checked at the point of use: read, write and execute, owner/group/others, `setuid`/`setgid`, *sticky bit* and capabilities. *File capabilities* live in `security.capability`; the ambient set preserves them after `exec` of unprivileged files and *securebits* control transitions. Signals, `reboot`, `chroot` and `setpriority` are authorized by UID or capability.

seccomp BPF examines syscall number and arguments, with lethal mode; the flags `ro`, `nosuid`, `nodev`, `noexec` and `nosymfollow` restrict a tree; `openat2` with `RESOLVE_*` and `O_NOFOLLOW` limit escapes; namespaces isolate mount, UTS, PID, user, network and IPC; cgroup2 limits and accounts; LSMs provide mandatory policy. An ignored flag isolates nothing.

DragonOS brings together cloud features (namespaces, cgroup2, seccomp, eBPF, kprobes, netns/veth/bridges, nftables, vsock, FUSE) without DRM/Wayland: breadth does not equal desktop or verified isolation. Ferrix designed namespaces from the start, against the cost of adding them on top of global tables. Handles with rights (vibeOS, Scarlet, Ferrix with nine objects) validate an index in a table and check rights on each use. Scarlet translates Wayland in an unprivileged process (`wayland-bridge`) and FTL places Linux compatibility in userspace.

## 5. Hardware isolation: IOMMU, DMA, boot and modules

The IOMMU (VT-d, SMMUv3) translates DMA addresses and confines each device to its range; without it, a faulty driver or peripheral corrupts memory. Descriptors and lengths are validated, registers go through allowlists and DMA is not trusted. The kernel validates ACPI, ranges, checksums and its `BootInfo` contract (magic and version), without trusting the loader or executing data. Secure Boot and TPM2 add signatures, PCRs and recovery; OVMF with Secure Boot is not a production chain. The build → artifact boundary requires a pinned toolchain, vendoring, SBOM, signatures and reproducibility.

| Model | Examples | Isolation | Cost |
|---|---|---|---|
| drivers in kernel | Linux, Ferrite, Rux; Asterinas with `Driver<B>`/`ClassDevice<C>`/`Attr<D>` | full trust in the driver; large TCB | performance and simplicity |
| drivers in userspace + IOMMU | Ferrix (ring 3 with `Job`), qunix in design, Redox | isolated crash and restart; mandatory IOMMU | rings or IPC, lifecycle, driver ABI |
| modules with own ABI | Kavrion KMA, Zinnia ELF libraries | limited and signed trust; does not isolate memory | version, signature, compatibility |
| Linux modules (`.ko`) | outside Kavrion's MVP | inherits Linux's TCB | full KABI and huge scope |

Ferrix takes drivers to *ring 3*: `devmgr` launches each one as a process with `IoMapping` per BAR, `Interrupt` tied to a `Port`, `Vmo` for DMA with an IOMMU domain and `Channel` to the kernel; the data path uses shared rings and a doorbell, and `Job`s allow killing and restarting a hung driver. Asterinas reduces class errors with its typed device model (bus, device, class and sysfs attribute without *downcasts*). Ferrite applies conservative *bring-up* policies: PCI blocklist, NVMe read-only until both GPT copies are verified, administrative command allowlist and orderly shutdown on panic. The rule for modules is an own, versioned, signed ABI separated from the Linux ABI; loading `.ko` or DKMS is another project.

## 6. Verification, fuzzing and evidence

Verification prioritizes the small and dangerous: futex, page tables, timers, allocators and refcounts. Kani and CBMC check `unsafe` functions and refcounts; Loom and SPIN model concurrency protocols; Miri detects *undefined behavior* in pure code; lockdep and debug checks watch synchronization; fuzzing covers ELF, cpio, ext4, network and ACPI parsers. None proves the whole kernel.

Evidence is organized per claim: a "green" without command, profile, acceleration (KVM or TCG), CPUs, RAM, timeout and log is not evidence, and a test that cannot fail proves nothing, hence negative controls. Ferrite combines nine suites (ABI, audio, network, ext4/JBD2, USB, CUDA, SMP lockdep, parsers and Loom/Kani), differential comparison against Linux and desktop soak. Rux adds 164 Kani tests, 1.190 host tests, 8 Loom scenarios, 4 SPIN models, nightly Miri, LTP 1.139/1.869, 2.706 cases and 38 recorded divergences. Ferrix uses boot gates with negative controls, fuzzing and Miri; Asterinas has OSDK, `ktest` and xfstests.

## 7. Case study: Kavrion and X

Kavrion adopts an adapted *framekernel*: a single address space, `kernel-core` and `arch/x86_64` as TCB, `unsafe` only there with `// SAFETY:` and safe APIs, and bounded debt in `loader`, copies and `init` of `kernel/src`. The workspace has 14 members with an acyclic DAG; Rust 2024 with toolchain 1.100.0, no external crates except vendored `uefi = "=0.42.0"`, no `unwrap`/`expect`/`todo!`/`unimplemented!` outside tests and limits of 600/800 lines.

| Area | Implemented | Debt or limit |
|---|---|---|
| Memory | W^X, direct map NX, SMEP/SMAP/UMIP/NX, guard pages, user fault → `-EFAULT` | KASLR, *higher-half* and TCB hardening to be verified |
| Access | caps v3, ambient, securebits, file caps, seccomp BPF (incl. lethal), VFS permissions, `openat2` | full ACL/xattr for udev/logind/journald; cgroup stats, `SO_PRIORITY`, `RUSAGE_CHILDREN` being polished |
| Isolation | mnt/UTS namespaces, cgroup2, `O_NOFOLLOW` | PID, user, net and IPC, partial `ptrace`, LSM and strong sandbox outside the minimum |
| Hardware | IOMMU/VT-d by BDF in QEMU, validated descriptors, KBI, Secure Boot/TPM2 in OVMF+swtpm | strict DMA isolation per device/driver |
| Modules | KMA ELF64 `ET_REL` (`.kma.meta`/`.kma.signature`), without TLS, constructors or W+X; Ed25519, keyring, revocation, symbols by hash | hardening, formalization and key rotation; KMA-M0 to M3 in QEMU |
| Side channels | outside the MVP | KPTI and Spectre/Meltdown declared a limit |
| Supply | pinned toolchain, vendored `uefi`, ChaCha20 CSPRNG (RDRAND/RDSEED), `getrandom` | SBOM, signatures and reproducibility evolving |

KMA is packaged as `kavrion-module-<nombre>` (TOML, `modules.dep`, version dependency); `kavrion-kernel-policy` uses the `kavrion` profile, offers `arch-compat`, warns on or blocks DKMS and blocks Linux kernels unless `--force`. Tests cover systemd 262, NetworkManager, dbus-broker and udev, sandbox with seccomp/namespaces/file caps, TPM and Secure Boot in QEMU, KMA with a manipulated fixture, parser fuzzing and Loom/SPIN/Kani/Miri.

The per-delivery checklist requires: (1) safe copies, `EFAULT`, no panics or leaks; (2) W^X, guard pages, COW, refcounts and pins; (3) real caps, seccomp and file caps, honest namespaces; (4) validated descriptors and tables, IOMMU, without trusting firmware or device; (5) structs with size/offset tests, correct `errno`, fuzzing/LTP/differential; (6) pinned toolchain, SBOM/signatures, secrets outside the repo.

## 8. Open limits

No model eliminates risk. The monolithic model pays a large TCB; the microkernel shifts the cost to IPC and protocols; the *framekernel* depends on the soundness of its framework and on the risk that the TCB grows. Rust eliminates classes of memory errors in safe code, not logical, concurrency, DMA or `unsafe` design errors; formal verification covers models and primitives, not the whole kernel. IOMMU, Secure Boot, TPM and DMA isolation are only demonstrated on real hardware; side channels and supply chain usually remain outside the initial scope.

## Conclusions

Kernel security rests on explicit boundaries and checkable controls: bounded TCB with audited `unsafe`, memory protections, access control at the point of use, IOMMU and measured boot, and verification with negative controls. Credible projects publish their `unsafe` budget, tests and limits. In Kavrion the base controls are tested in QEMU; strict DMA isolation, the remaining namespaces, `ptrace`, LSM, side channels and KASLR/TCB verification remain as declared debt.

---

*Series «The Frontier of the Kernel»: [index](../introduccion-y-metodo/) · previous: [Memory, processes and IPC — The Frontier of the Kernel — IV](../memoria-procesos-e-ipc/) · next: [Filesystems and VFS — The Frontier of the Kernel — VI](../filesystems-y-vfs/).*
