---
title: "Patterns, risks and open agenda — The Frontier of the Kernel — XII"
description: "Catalog of patterns and antipatterns in kernels with Linux ABI, risks and research agenda, compact glossary, licenses, updating method and acceptance criteria."
keywords: ["design patterns", "antipatterns", "Rust kernels", "Linux ABI", "unsafe", "framekernel", "IOMMU", "concurrency", "formal verification", "research agenda", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 12
categories: ["Technology", "Research", "Operating systems", "Patterns & risks"]
image: "/images/blog/nucleo-frontera-12.webp"
---

# Patterns, risks and open agenda — The Frontier of the Kernel — XII

## Summary

This part closes the series with patterns by area, antipatterns and alternatives, risks of Rust kernels with Linux ABI, agenda, glossary, licenses, updating and criteria for "ready for use"; Kavrion/X is a bounded case.

## 1. Patterns by design areas

Patterns distilled from Ferrix, Ferrite, Rux, Zinnia, Asterinas, Scarlet, justOS, vibeOS and Kavrion.

### 1.1 TCB and `unsafe`

- **Framekernel with solid APIs (Asterinas, Kavrion).** `unsafe` in a minimal frame (OSTD; `kernel-core`/`arch`); asking for a raw pointer betrays an insufficient API.
- **Budget and mechanical gate for `unsafe` (Rux, OchraOS).** `forbid(unsafe_code)` outside the audited list, automatic gate and `SAFETY:` with `INV-*`; Rux: 1,16 %.
- **Verified layers and restricted device access (Ferrix).** Role per file, MMIO allowlist and pure logic in `src/lib/`.
- **Formal verification and concurrency models (Rux, Ferrite, SaeOS).** Kani/CBMC for `unsafe` and refcounts, Loom/SPIN for concurrency; focus on futex.

### 1.2 Objects and ABI

- **Handles with rights (vibeOS, Ferrix, Scarlet).** Handle per process; `fork`/`exec` delegate without escalating; `Job` kills groups. Kavrion: POSIX fds and KMA/DMA rights.
- **Typed UAPI and explicit dispatch (Ferrite, Scarlet, Rux).** Structs in `uapi`, single `errno` conversion, `#[repr(C)]` with tests and C boundary.
- **Divergence log (Rux).** Each deliberate difference from Linux keeps reason, impact, tests and date.

### 1.3 Concurrency and scheduling

- **Invariants in types (Rux).** Lock keys with invalid nesting that does not compile, typed timers and per-CPU only with `with(f)`.
- **Async in the kernel (Moss).** Blocking syscalls as `async fn`; `.await` prevents holding spinlocks and `.interruptable()` handles signals.
- **Scheduling domains (Ferrix).** Throughput (EEVDF), SoftRt (FIFO/RR) and HardRt (EDF+CBS with admission); change in quiescence.
- **Per-CPU run queues versus global queue.** Rux: global queue of five classes; Ferrite and vibeOS: per-CPU run queues with stealing; measure latency.
- **Completions and resources (Kavrion).** Pending per logical resource (group leader); changes in `pending` require poll/epoll and signal regression tests.

### 1.4 Memory and VFS

- **Unified VMO (Ferrix, vibeOS).** One object for anonymous, page cache, `shm` and DMA; `AddressSpace` maps VMAs over VMOs; the block driver fills that VMO.
- **Lightweight path walk and dcache (Rux, Kavrion).** Rux: typed per-CPU reclaims and negative dentry; Kavrion: LRU `dir_cache` with invalidation and `Weak` inodes.
- **Reclaim and writeback.** Global LRU with bypass for large reads, dirty watermark, DMA/mmap pins and tmpfs with writeback on `msync`.
- **FS tests.** Host: parsers and checksums; guest: POSIX, xattrs/ACL, mounts and overlay; chaos: power-cut with `e2fsck`/`btrfs check`; Asterinas and Rux: xfstests.

### 1.5 Drivers

- **Userspace drivers with IOMMU (Ferrix, Redox, qunix).** Kernel enumerates buses; `devmgr` launches the isolated driver with shared rings, IOMMU and restart.
- **Modules with own ABI (Kavrion KMA, Zinnia).** ELF `ET_REL`, no constructors or TLS, metadata, signature, versioned symbols; Kavrion: crates and KMA.
- **Typed device model (Asterinas).** `Driver<B>`, `ClassDevice<C>` and `Attr<D>` relate bus, class and sysfs attribute; single registration and no downcasts.
- **Hardware security (Ferrite).** PCI blocklist, block writes disabled until GPT is verified, administrative allowlist and orderly shutdown on panic.

### 1.6 Boot and distribution

- **Verifiable boot and fallback (Ferrix, justOS, Kavrion).** Verify checksums or signatures before changing `default`, keep the previous entry and test rollback; justOS A/B; Kavrion KBI.
- **Minimal initramfs and real rootfs.** Mount the root and run init; drivers embedded or in initrd; mount pseudo-filesystems; `argv` with NUL.
- **Native distribution with standard packages.** Kavrion (xpm, policy, xinstall, online ISO), Ferrite (Arch PKGBUILDs), Ferrix (userland and Debian); reduces porting.
- **Branding and compatibility separated.** `SYSNAME=Linux` may be required for glibc/systemd; visible branding is X + Kavrion, without "Linux" in login, MOTD or GRUB.

### 1.7 Verification and delivery

- **Evidence per claim and negative controls.** Test and log per critical function; the negative control must make it fail; without command, environment, timeout and log it is not evidence.
- **Differential ABI (Ferrite, Lynux, OchraOS).** Same binary on Linux host and guest, comparing output, `errno` and effects; each divergence remains as a case.
- **Guest suite with LTP and xfstests.** Rux (2.706 cases; LTP 1.139/1.869), Asterinas (xfstests for FS and overlay); Kavrion: smokes, no differential suite.
- **Performance gates and soak.** Baselines and bands (scheduler, FS, IRQ, IPC), hours-long soak with several CPUs and zero panics; regressions >10 % block release.
- **Operational documentation and honest limits.** README, technical docs, structure and status per repository, log per claim and visible "not finished".

## 2. Summary matrix

| Area | Patterns and references | Lesson |
|---|---|---|
| TCB and `unsafe` | Framekernel, gate, layers, models (Asterinas, Rux) | APIs and gates |
| Objects and ABI | Handles, typed UAPI, divergences (Ferrix, Rux) | Contract and traceability |
| Concurrency | Invariants, async, domains, run queues (Rux, Moss) | Measured policy |
| Memory and VFS | VMO, path walk, dcache, reclaim (Ferrix, Kavrion) | Coherence and invalidation |
| Drivers | Userspace + IOMMU, modules, typed device (Ferrix, Asterinas) | Isolation and lifecycle |
| Boot and distribution | Fallback, minimal initramfs, packages, branding (Kavrion, Ferrite) | Rollback and identity |
| Verification and delivery | Evidence, negative control, differential ABI, LTP/xfstests (Ferrix, Rux) | Environment and limits |

## 3. Antipatterns

### 3.1 Architecture

| Antipattern | Why it fails; alternative |
|---|---|
| TCB inflated for convenience | Drivers or services in `unsafe`; safe API or service outside |
| Microkernel without IPC budget | No rings or fast path; design fast IPC first |
| Monolith without boundaries | `unsafe` and global pointers; confine with gates |
| Linux KABI "for later" | `.ko`/DKMS requires LinuxKPI; reject; own ABI (KMA) |
| Kernel coupled to desktop | Hyprland/wlroots code; generic interfaces; compositor in userspace |

### 3.2 ABI and semantics

| Antipattern | Why it fails; alternative |
|---|---|
| False success or silent `ENOSYS` | Deceives userspace and corrupts; classified `-ENOSYS` or implement |
| Ignoring flags | `O_CLOEXEC`, `O_NONBLOCK`, `SA_RESTART`, `CLONE_*`, `SO_*`, `RESOLVE_*`, `EPOLLET`/`EPOLLONESHOT` change semantics; implement and test |
| Faking `uname` or version | Hides taint from systemd; document `old-kernel` warning |
| Confusing fd with object | `dup`/`SCM_RIGHTS` share state; share object, do not copy |
| Ignoring exact `errno` | `EINTR`, `EAGAIN`, `ENOTTY`, `EEXIST`, `EINVAL` are contract; respect and test |
| Not recording divergences | Reappear as bugs; log with reason, impact, tests and date |

### 3.3 Memory and concurrency

| Antipattern | Why it fails; alternative |
|---|---|
| Panics on OOM (`unwrap`/`expect`) | One failure brings down the system; fallible allocation |
| Locks while sleeping or in `.await` | Deadlocks; sync/async discipline |
| Ignoring cache invalidation | Intermittent failures; invalidate on every mutation |
| Large objects on stack | Zinnia: ≥28 KiB, 128 KiB debug; `Box`, arenas or in-place constructors |
| UP disguised as SMP | Missing run queues, migration, IPIs and TLB shootdown; real SMP with 4/8 CPU and soak |
| Trusting DMA | Defective driver corrupts memory; IOMMU and validated descriptors |

### 3.4 Engineering process

| Antipattern | Why it fails; alternative |
|---|---|
| Infallible tests | Without negative control they test nothing; break them and see them fail |
| "Green" without environment | Not reproducible; record release, KVM/TCG, CPUs, RAM, timeout and log |
| Optimizing without measuring | Kernel <10 % of boot; FS and systemd weigh; measure phases with equal hardware and rootfs |
| Copying without license | GPL-2.0-only, AGPL or no license; ideas yes; code only if compatible |
| Trusting headlines | Figures without tests, releases or logs; primary evidence and limits |
| Changing language by fashion | Zinnia for shared modules and nightly; Kavrion uses stable toolchain and KMA; evaluate own constraints |
| Retrofit of namespaces/globals | Global tables without a plan cost years later; namespaces from the start |

## 4. Risks and open agenda

### 4.1 General risks of Rust kernels with Linux ABI

| Risk | Observation | Work direction |
|---|---|---|
| Real hardware | Almost all in QEMU/OVMF | Intel/AMD matrix, NVMe, xHCI, NIC, ACPI |
| Accelerated GPU | llvmpipe and virtio-gpu 2D dominate | Atomic DRM, GBM, dma-buf/PRIME; no real GPU in MVP |
| Strict IOMMU/DMA | IOMMU per BDF; Ferrix ring 3 requires VT-d/SMMUv3 | Per-device domains, validated descriptors, MMIO allowlist |
| SMP | Run queues, migration, IPIs, TLB shootdown, lockdep; Ferrite 24 CPU | 4/8 CPU, wakeup latency, soak |
| Durability/LUKS | ext4 without journal; Ferrite JBD2; Ferrix btrfs with replay | JBD2 or recovery, power-cut, decide LUKS/btrfs |
| ABI conformance | LTP/xfstests incomplete; divergences unrecorded | Differential suite, local LTP/xfstests, log |
| Live medium | Depends on another kernel (squashfs/ISO9660) | Own formats or alternative rootfs in initramfs |
| Supply chain | No keys, reproducible signing, Secure Boot or SBOM | Key policy, reproducible builds, SBOM |
| Formal verification | Proving the whole kernel is not viable | Kani/CBMC, Loom/SPIN, Miri, fuzzing, `unsafe` budget |
| Sustained performance | A fast boot does not prove stability | Baselines, regression guards, soak |

### 4.2 Case study: pending items and risks of Kavrion and X

Cut 2026-12-20: Kavrion/X shows the gap between MVP and real use. The online E2Es (`core`, `core` + `cowsay`) and the UEFI/GRUB boot of the ISO are verified; interactive `xinstall` in a real VM is missing. The Arch live kernel prints "Linux version…" and `7.3.9-arch1-1`: branding debt.

| Front | Status | Next step |
|---|---|---|
| Interactive installer | Automatic E2Es; manual flow not closed | Reproduce, fix and validate through login |
| Branding without "Linux" | ABI may require `SYSNAME=Linux`; inherited strings | Inventory GRUB, console, `uname`, `os-release`, login |
| Full/desktop validation | Last `full` + Hyprland on previous build | E2E on 2026-12-20 or later ISO; real Wayland, graphical boot |
| Physical hardware | Almost all in QEMU/OVMF | Minimal Intel/AMD matrix and peripherals |
| Production GPU/Wayland | llvmpipe, virtio-gpu 2D; no render node/GBM/PRIME | Atomic DRM, dma-buf/PRIME, syncobj |
| Persistence/recovery | ext4 without journal; no LUKS/btrfs; rollback tested | JBD2 or recovery; power-cut with `e2fsck` |
| Concurrency/scaling | UP focus; SMP pending; IOMMU per BDF | Run queues, migration, IPIs, TLB shootdown, IOMMU domains |
| ABI/conformance | No differential suite or local LTP/xfstests | Differential suite, LTP/xfstests, `ENOSYS` log |
| Production chain | No keys, reproducible signing, Secure Boot or SBOM | Key policy, reproducible release, SBOM |

Phases: immediate (installer, branding, `full` E2E, ISO with hash); robustness (ABI suite, power-cut, SMP/soak, IOMMU, TCB, gates); platform (hardware, GPU, own live kernel, signatures, self-hosting `rustc`/`cargo`/QEMU).

### 4.3 Open research questions

- Linux kernel outside the live medium without squashfs/ISO9660.
- Minimal atomic DRM/KMS, GBM and PRIME.
- Small TCB with drivers, KMA and namespaces.
- Fair, low-latency SMP scheduler.
- Local ABI suite: LTP, xfstests or differentials.
- Fair measurement against Linux, same rootfs.
- Data guarantee for MVP and release.
- X/Kavrion branding separated from ABI strings.

### 4.4 "Ready for use" acceptance criteria

1. Complete interactive installation and installed boot.
2. Visible X + Kavrion branding, without "Linux"/"Arch".
3. Network, software Wayland and Arch/AUR operational.
4. Kernel/KBI rollback with fallback.
5. Documented power cut and no corruption.
6. Green, reproducible suite, with evidence and limits.
7. Real hardware in an agreed minimal matrix.
8. Release: keys, signatures, reproducibility, SBOM.

## 5. Compact glossary

| Term | Definition |
|---|---|
| ABI | Binary contract: syscalls, layouts, `errno`, flags. |
| dcache | Cache of dentries for paths. |
| DRM/KMS/GEM | Graphics, modes and GPU buffers. |
| dma-buf/PRIME | Buffers shared between devices. |
| EEVDF | Fair scheduling by virtual deadlines. |
| ENOSYS | Error of unimplemented syscall. |
| framekernel | Monolith with a TCB framework for `unsafe`. |
| futex | Wait/wake on shared memory. |
| handle/rights | Opaque reference with per-use permissions. |
| IOMMU/VT-d | Isolation of device DMA. |
| initramfs | Initial FS that mounts the root. |
| KABI | Linux internal ABI for `.ko`. |
| KBI | Kavrion EFI image with initramfs. |
| KMA | Module ABI: signed and versioned `.kmod`. |
| LTP | Linux Test Project for conformance. |
| memfd | Anonymous in-memory file with seals. |
| page cache | Cache of file pages. |
| run queue | Queue of ready tasks. |
| SMP | Multiple CPUs with shared memory. |
| TCB | Code whose correctness sustains security. |
| VFS | Common layer for files, inodes and mounts. |
| VMO | Unified memory: anonymous, shm, page cache, DMA. |
| W^X | Page not writable and executable at the same time. |
| xfstests | Reference filesystem suite. |
| xpm/xpkg/xpm-aur | Manager, builder and AUR helper. |

## 6. Licenses and reuse conventions

Snapshot 2026-12-18. Licenses according to metadata; review `LICENSE`, `NOTICE` and compatibility with Kavrion's GPL-3.0-or-later/commercial. This is not legal advice.

| License | Practical compatibility | Precautions |
|---|---|---|
| MIT/BSD/Apache-2.0 | Attribution and notices; Apache adds patents | Keep copyright and `NOTICE` |
| MPL-2.0 | Per-file copyleft | Notices in modified files |
| GPL-2.0-only | Incompatible with GPL-3.0-only | Reimplement; legal review |
| AGPL-3.0-only | Strong copyleft even over network | Ideas only without legal review |
| No license | Not reusable | Read only; ideas, never code |

Repositories: Ferrix (https://github.com/ferrix-os/ferrix), Ferrite (https://github.com/lxe/ferrite), Rux (https://github.com/topkernel/Rux), Zinnia (https://github.com/zinnia-os/zinnia), Asterinas (https://github.com/asterinas/asterinas), Scarlet (https://github.com/petitstrawberry/Scarlet) and justOS (https://github.com/justapps-it/justOS). External figures self-declared.

## 7. How to update the compendium

Sources A (code, documentation, measurements), B (public repositories), C (discovery); evidence E1 (local log) to E5 (rumor). A verified claim requires a reproducible procedure, dated environment, a test that fails when the function is broken and written limits. Updating: detect change, correct the thematic document, update figures with date and command, reflect status in risks and questions, review links and index and record sources with URL/date.

## 8. Conclusions

The catalog shows convergences: a small TCB is sustained with safe APIs and mechanical gates; ABI demands differential evidence and a divergence log; concurrency improves with type invariants and measurement on real loads; memory and VFS depend on coherence and invalidation; and isolated drivers, reversible boot and performance gates are maturity requirements. Antipatterns concentrate debt: inflated TCB, false success, ignored flags, OOM panics and held locks.

In Kavrion/X, E2Es do not replace the interactive installer, the live kernel introduces foreign branding, the lack of a journal limits durability and ABI conformance and release security remain pending. No compared project combines a small TCB, accelerated Wayland, standard packages and reproducible validation. Limitations: dated snapshot, no new campaigns and different criteria. Future work: real hardware, GPU, strict IOMMU, SMP, durability and reproducibility with fallible tests, comparison with Linux and published limits.

---

*Series «The Frontier of the Kernel»: [index](../introduccion-y-metodo/) · previous: [State of the art: Rust kernels — The Frontier of the Kernel — XI](../estado-del-arte-kernels-rust/).*

**Parts of the series**

1. [Kernel design: analysis framework and method — The Frontier of the Kernel — I](../introduccion-y-metodo/) — What a kernel is, what problems it solves, with what criteria it is evaluated and how it was investigated; scope and method of the series.
2. [Organization models and the trust boundary — The Frontier of the Kernel — II](../modelos-de-kernel-y-frontera-de-confianza/) — Comparison of organization models, trusted computing base, handles and rights, and trade-offs between performance, isolation and verifiability.
3. [ABI, syscalls and compatibility — The Frontier of the Kernel — III](../abi-syscalls-y-compatibilidad/) — What the userspace ABI is, how the Linux x86_64 contract is implemented, L0–L6 levels, honest ENOSYS and compatibility verification.
4. [Memory, processes and IPC — The Frontier of the Kernel — IV](../memoria-procesos-e-ipc/) — Physical and virtual memory, page cache, processes and threads, signals, scheduling, IPC and isolation mechanisms.
5. [Security and isolation — The Frontier of the Kernel — V](../seguridad-y-aislamiento/) — Threat model, TCB and unsafe, memory protections, access control, IOMMU and verification methods.
6. [Filesystems and VFS — The Frontier of the Kernel — VI](../filesystems-y-vfs/) — VFS, path resolution and mounts, ext4, tmpfs, overlay, consistency, page cache, permissions and notifications.
7. [Networking, drivers and hardware — The Frontier of the Kernel — VII](../red-drivers-y-hardware/) — Network stack and TCP/IP, DHCP and netlink, driver models, KMA modules, IOMMU/DMA and hardware testing.
8. [Graphics and the Wayland session — The Frontier of the Kernel — VIII](../graficos-y-wayland/) — DRM/KMS, GEM, evdev, Mesa llvmpipe, Wayland session, desktop requirements and comparison between kernels.
9. [Boot, packaging and lifecycle — The Frontier of the Kernel — IX](../arranque-empaquetado-e-instalacion/) — UEFI, initramfs, image formats, packaging, installer, online ISO, update and lifecycle.
10. [Sizes, performance and validation — The Frontier of the Kernel — X](../tamanos-rendimiento-y-validacion/) — Measurement of sizes, boot and performance; test pyramid, differential ABI, fuzzing and reproducibility.
11. [State of the art: Rust kernels — The Frontier of the Kernel — XI](../estado-del-arte-kernels-rust/) — Ferrix, Ferrite, Rux, Zinnia, Asterinas, Scarlet, justOS and others: comparison, lessons and gaps to run desktops.
12. [Patterns, risks and open agenda — The Frontier of the Kernel — XII](../patrones-riesgos-y-agenda/) — Patterns and antipatterns, open risks, research agenda, glossary, licenses and conclusions.
