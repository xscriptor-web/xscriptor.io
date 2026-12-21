---
title: "Kernel design: analysis framework and method — The Frontier of the Kernel — I"
description: "A review of kernel design: definition and the userspace-kernel boundary, evaluation criteria for ABI, TCB and evidence, overview of models, method of sources and limits."
keywords: ["kernel design", "userspace-kernel boundary", "userspace ABI", "KABI", "TCB", "framekernel", "research methodology", "evidence levels", "operating systems", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 1
categories: ["Technology", "Research", "Operating systems", "Kernel design"]
image: "/images/blog/nucleo-frontera-1.webp"
---

# Kernel design: analysis framework and method — The Frontier of the Kernel — I

## Summary

This first part establishes the analysis framework: what a kernel is, what minimal functions it assumes and why the userspace-kernel boundary concentrates the risk. Three criteria are defined —observable ABI contract, small and auditable TCB, and reproducible evidence—, the overview of models is summarized and the method is described with A, B and C sources, E1–E5 levels and contextualized measurements. The limits are declared and Kavrion and X are presented as a bounded case study.

## 1. Definition and functions of the kernel

A kernel is the privileged software that mediates between hardware and user processes. It is not limited to executing syscalls: it determines what each process can observe and modify, how the CPU is shared out, what memory is visible and which operations cross privilege. From this five minimal functions derive:

- **CPU isolation and multiplexing**: scheduling, context switching, interrupts and timers;
- **memory management**: virtual address translation, address-space protection, page allocation and reclamation;
- **communication with the outside**: syscalls, signals, IPC, sockets, files and devices;
- **access control**: credentials, capabilities, permissions and isolation between processes and containers;
- **boot and shutdown**: firmware, kernel loading, initramfs, `init` and transition to userspace.

These functions are independent of language and organization model; it is advisable to evaluate what each design guarantees before how it implements it.

## 2. The userspace-kernel boundary as an untrusted surface

The critical boundary is userspace → kernel. Every datum that crosses it comes from unprivileged code and is untrusted: pointers, lengths, descriptors, ABI structures, network messages and device data. A secure design reduces the operations that cross the boundary and makes its rules explicit: copies from and to user with range and overflow checking, recoverable errors (`EFAULT`), user page faults that terminate the process and not the kernel, and limits per process or object.

Five other boundaries complete the analysis: kernel → hardware (DMA without IOMMU or descriptor validation), network → kernel (bounded parsers), firmware → kernel (ACPI and checksums, non-executable data), build → artifact (pinned toolchain, SBOM and signatures) and modules → kernel (own ABI, version, signature and least privilege). Part V develops them.

## 3. Evaluation criteria: ABI, TCB and evidence

The series evaluates kernels with three criteria independent of language and popularity.

**Observable ABI contract.** The userspace ABI makes it possible to execute existing binaries: syscall numbers, calling convention, layouts, `errno`, flags, ioctls, semantics of `/proc` and `/sys`, netlink, ELF, signals and futex. It is measured by executing real programs —glibc, bash, coreutils, systemd, NetworkManager, xpm, Mesa, compositors—, not only tables. Linux's internal KABI (structures, symbols and `.ko` modules) is unstable and a different target: the userspace ABI can be reimplemented without Linux code. Evaluation requires `-ENOSYS` for what is not implemented, distinguishing a correct stub from a dangerous approximation, recording each divergence with reason, impact, tests and date, and not falsifying `uname` or versions.

**Small and auditable trusted computing base.** The TCB is the code whose correctness is necessary for security. The criterion requires showing where `unsafe` lives, what safe APIs wrap it, what automatic gates prevent its expansion, how much it weighs and which parts have formal verification or concurrency models. A reduced TCB needs solid APIs and mechanical control to be a guarantee.

**Reproducible evidence.** Every strong claim must be traceable to a log, command or test. A "green" without profile, acceleration (KVM or TCG), CPUs, memory, timeout and log is not evidence. Negative controls are used (break the check and confirm that it fails) and the scale of section 5.

## 4. Overview of organization models

Six families summarize the designs; the table collects organization, costs and examples, and part II develops models, TCB, handles with rights and trade-offs.

| Model | Organization | Advantages | Costs | Examples |
|---|---|---|---|---|
| Monolithic | Services and drivers share space and privileges | Direct calls, performance, simple boot | Large TCB; a defective driver affects everything | Linux, BSD, Ferrite, Rux |
| Microkernel | Only IPC, scheduling and memory in kernel; drivers and FS in userspace | Isolation and restart of services | IPC cost, context switches, protocols | seL4, Redox, QNX |
| Framekernel | One address space; a framework encapsulates `unsafe`; services in safe Rust | Performance close to monolithic, bounded TCB, safe APIs | API and dependency discipline; risk of growing TCB | Asterinas, Kavrion |
| Unikernel | Kernel and application linked into one image | Minimal size and surface | Does not run general userspace or desktops | MirageOS, specialized apps |
| Hybrid / multi-ABI | Common core with personalities for several ABIs | Reuses objects across ABIs | Translation and multiplied testing | Scarlet, Windows NT |
| Userspace kernel | The compatibility layer runs on another kernel | Isolation and portability | Dependence on the host; limited performance and hardware | gVisor, WSL1, FTL |

Real projects occupy intermediate positions: Ferrix maintains a monolithic kernel but moves drivers to ring 3 with IOMMU; Asterinas and Kavrion adopt framekernel; Zinnia is modular with ELF drivers; Scarlet combines a native core with Linux, Android and xv6 personalities over common objects. The classification is indicative.

## 5. Method, sources and evidence levels

The compendium separates three types of source and two planes: the local case and the comparative public research.

| Level | Source | Use | Precautions |
|---|---|---|---|
| A | Reproducible local code, documentation and measurements | Architecture, mechanisms, commands, limits, sizes and tests | Documentation may be outdated; state date, profile, acceleration and command |
| B | Repositories, public documentation, releases and checklists | Comparative matrix, patterns, lessons and Wayland/DRM requirements | Self-declared figures; contrast with tests, releases and logs; verify license |
| C | Secondary summaries, press and discussions | Initial discovery | Do not use as sole evidence of capabilities or performance |

For the local case, authoritative documentation was read (architecture, subsystem design, standards, roadmap, ADR) and that of each component; code was reviewed when a critical figure or behavior required it; commands, logs, artifacts and test dates were examined; `.rs` files were counted excluding `target/`, `.git/`, `vendor/`, `.local/` and tools with their own workspace; and binaries and images were measured with `stat`. The count uses file lines —inline tests and comments included— and is dated. ISO size includes live kernel, initramfs, squashfs rootfs, loaders and metadata, and varies with profile, cache and date; an official 13 KiB initramfs is not compared with an Arch live of ~236 MiB.

In performance, systemd's `Startup finished in ...` and wall time to login in the serial log are used; kernel/initramfs and userspace are separated, and firmware and stub are measured with early marks. Every measurement states profile, release/debug, KVM/TCG, CPUs, RAM and rootfs. Comparison with Linux requires the same hardware, rootfs and services, separating pure userspace from kernel+init+userspace.

For external projects, keyword discovery was combined (`rust kernel linux abi compatible`, `wayland kernel language:Rust`), reading of READMEs, verification of identity, license and default branch (relevant in rewrites such as Zinnia), primary documentation (`ARCHITECTURE`, `TESTING`, `ROADMAP`, `BENCHMARKS`, issues and PRs), inspection of the tree, classification into Tier A, Tier B or adjacent, and extraction of lessons.

The quality criteria are triangulation (code, log or documentation; for external ones, README plus tests or releases), traceability (each figure links to a source; what is unverified is marked), separation of levels (explicit origin), currency (dated snapshot) and neutrality (limits and failures too).

| Level | Definition and example | Confidence |
|---|---|---|
| E1 | Measured locally and reproducible with a log, such as `Startup finished in 3,8 s` in a VM | High for that environment; not generalizable |
| E2 | Green test in the repository, such as 2797 in the workspace or 729 in `mkxiso` | High for what it covers; may not cover real integration |
| E3 | Documented without a log, such as line counts or binary size in a README | Medium; verify in code or artifact |
| E4 | External capability claim, such as "runs GNOME Wayland" in a README without logs | Low until releases or tests are verified |
| E5 | Rumor or secondary summary | Very low; discovery only |

Local figures are labeled with date and E1–E3 context; external ones as E3 or E4 unless there is strong public evidence. Popularity does not measure technical relevance: small projects in the snapshot contribute concrete practices.

## 6. Limits, comparability and updating

The cut-off for Kavrion and X is 2026-12-20; for external projects, 2026-12-18. Both trees change, so size, performance and stars may become outdated. No new tests were run: existing results are collected and tree and artifact sizes are measured. Neither was every external project cloned and executed; self-declared capabilities are contrasted with primary sources, tests, releases and explicit limits, but the tables are indicative, not legal audits.

Comparability is limited: the criteria for "kernel", "userland" and "supports Wayland" vary, and line metrics depend on whether they include tests, comments or tools. Licenses are summarized in SPDX according to metadata; before reusing code one must review `LICENSE` and `NOTICE`. No secrets or infrastructure data are published.

Updating is a fixed procedure: detect a change in architecture, performance, tests, release or status; correct the figure in the thematic document; add date and command; update status and risks; review links; and record new sources with a date. A claim is verified when there is a reproducible procedure, environment and log, a test that fails if the functionality breaks —ideally with a negative control—, written limitations and, for external ones, a primary source with tests or a release.

## 7. Case study: Kavrion and X

Kavrion and the X distribution are a bounded case study, with locally measured data and their own limits. They are not the sole subject nor the judgment framework for other projects; the criteria are also applied to Linux, BSD, seL4, QNX, Redox, Asterinas, Ferrix, Ferrite, Rux, Zinnia, Scarlet and justOS.

| Aspect | Data from the 2026-12-20 snapshot |
|---|---|
| Kernel | Kavrion, written in Rust |
| Model | Framekernel: one address space; TCB in `kernel-core` and `arch/x86_64`; services in safe Rust |
| Contract | Linux x86_64 userspace ABI; does not implement Linux's internal KABI nor load `.ko` modules |
| Distribution | X |

Comparison with other projects relies on public sources; claims about Kavrion, on code, documentation and local measurements. The case illustrates decisions with local evidence and does not extrapolate conclusions to all kernels. The following parts develop each layer of the design and close with state of the art, patterns and agenda.

## Conclusions

The proposed framework separates three questions that are often mixed: what contract the kernel offers to userspace, what code must be correct to sustain security and what evidence supports each claim. The userspace-kernel boundary is the point of greatest risk and the practical criterion for judging designs: a reduced TCB requires solid and expressive safe APIs, and a broad ABI requires executing real programs with correct semantics. The A/B/C source method, E1–E5 levels and contextualized measurements compare projects of uneven maturity without turning self-declared figures into facts. The limits are explicit: dated snapshot, absence of new test campaigns and partial comparability. Part II enters into the organization models, the trust boundary, handles with rights and their trade-offs.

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

---

*Series «The Frontier of the Kernel»: [index](../introduccion-y-metodo/) · next: [Organization models and the trust boundary — The Frontier of the Kernel — II](../modelos-de-kernel-y-frontera-de-confianza/).*
