---
title: "Sizes, performance and validation — The Frontier of the Kernel — X"
description: "Study of size, boot and performance measurements, memory budgets, test pyramid, differential ABI, fuzzing, formal verification and reproducibility."
keywords: ["performance", "benchmark", "boot", "QEMU", "OVMF", "KVM", "differential ABI", "fuzzing", "formal verification", "reproducibility", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 10
categories: ["Technology", "Research", "Operating systems", "Performance & testing"]
image: "/images/blog/nucleo-frontera-10.webp"
---

# Sizes, performance and validation — The Frontier of the Kernel — X

## Summary

This part reviews how a kernel is measured and validated: conditions, sizes, binaries, images, memory, boot performance, test pyramid, differential ABI, fuzzing, formal verification and reproducibility. It uses Kavrion/X (2026-12-17/20) as a bounded example and compares Rux, Ferrite, Ferrix and Asterinas.

## 1. Measurement method and levels of evidence

Figures are snapshot data: code and binaries from 2026-12-20; performance and tests from documented measurements (2026-12-17/19), with profile, machine, load and version. Evidence ranges from E1 (local measurement with log) and E2 (green test) to E3 (documented), E4 (self-declared capability) and E5 (rumor); an E1 is not generalized.

Fixing the scenario is mandatory: release or debug profile (~3× slower and exhausts timeouts), KVM or TCG, CPUs/RAM, version and timeout. Every validation records command, profile, acceleration, CPUs/RAM, log, markers, failures, warnings, date and version; without that, a "green" is not evidence.

The method separates phases (firmware, stub, kernel, initramfs, systemd and first use), repeats to give range and median, contrasts wall clock with `Startup finished in ...`, records logs and compares with the same rootfs and hardware.

To compare sources there are levels A (code, documentation and own measurements), B (repositories and public documentation of other kernels) and C (summaries and notes). External figures are contrasted with tests, releases and logs; publishing command and environment, and applying the same criterion on both sides, are requirements for comparability.

## 2. Code sizes and limits

Lines do not measure quality; they size effort and relative weight. Because criteria vary (inline tests, generated, userland, comments), comparing requires the same criterion or `cloc`/`tokei`. The measurement (2026-12-20) counts `.rs` with inline tests, blanks and comments and excludes `target/`, `vendor/`, `.local/`, tools and scripts.

| Component | `.rs` files | `.rs` lines |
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

The bulk is in services (`kernel`, `kernel-fs`, `kernel-drivers`, `kernel-net`); the TCB (`kernel-core`/architecture and `kernel-abi`/`boot`) is a small fraction, consistent with the framekernel. Limits: 600 lines soft and 800 hard; `unsafe` forbidden outside the TCB (documented debt for loader, copies and init), target < 5 %; 14 members, 13 repositories; Rust 1.100.0; targets `x86_64-unknown-none`/`x86_64-unknown-uefi`; dependency `uefi = "=0.42.0"`.

Outside the case, Rux totals 454k lines (453.501 in `kernel/`, 97 % Rust), `unsafe` of 4.427 lines (1,16 %, 21 audited files), 349 syscalls and ~2.706 cases; Asterinas exceeds 250k (~200k Rust) with TCB ~14 % in OSTD, 240+ syscalls and 4 architectures; Ferrite is around 60k Rust lines across kernel, UEFI loader and vDSO; Zinnia cites 14,60 s build and ~7.390 files/4,0 GiB. Kavrion falls in the small or medium range; lines do not measure quality.

Lines also do not reflect generation, coverage or difficulty: Rux and Asterinas accompany the figure with a budget of `unsafe`, syscalls and tests. They serve for effort, not correctness.

## 3. Binaries, images and memory budget

Binaries depend on release/debug, features and configuration; images depend on the profile and what is embedded. Figures (2026-12-20) are `stat` of release.

| Artifact | Size |
|---|---:|
| `kernel-uefi.efi` release | 3.653.120 B (~3,48 MiB) |
| `initramfs.cpio` official | 13.312 B (~13 KiB) |
| `vmlinuz-linux` + `initramfs-linux.img` live | 17.478.144 B (~16,7 MiB) + 247.748.458 B (~236 MiB) |
| Online ISO | ~1,2 GiB |

The live figures are from Linux/archiso and the official initramfs does not include rootfs. Earlier figures (`BOOTX64.EFI` ~4,6 MiB, initramfs ~20,1 MiB) are different configurations, not contradictions if date and profile are cited.

| Resource or limit | Value |
|---|---|
| User high region | 1 GiB |
| Global page cache | 4096 pages = 16 MiB, bypass ≥128 KiB |
| ext4 `dir_cache` / read-ahead | 16.384 LRU entries / 8 blocks |
| UEFI heap | 512 MiB |
| Processes / fds / path | 2048 / 4096 / 4 KiB |
| VM RAM / idle target | 4–16 GiB / < 128 MiB |

The image and memory budget is set in layers: kernel, initramfs, rootfs and running state. Live images are compared carefully because the archiso initramfs includes firmware and modules and the compressed rootfs dominates the total; projects such as vibeOS (10,8 MiB) or justOS (A/B of 24 MiB) optimize the complete deployment. Memory values are design ceilings and must be contrasted with real RSS; Rux's 16 KiB stacks with guard page are an external reference.

## 4. Boot performance, operations and regressions

| Date and scenario | Boot | Breakdown |
|---|---|---|
| 2026-12-17, installed KVM image | ~28 s wall to login | `Startup finished in 250 ms (kernel) + 24,897 s (userspace) = 25,148 s`; local-fs 11,793 s; sysinit 22,375 s |
| 2026-12-19, full profile installed KVM | `Startup finished` 3,65–4,37 s (median 3,82 s); login 5,62–6,71 s (median 5,81 s) | kernel 124–156 ms + userspace 3,52–4,22 s |
| Linux on the same rootfs | total 6,3–8,2 s; login 9,5–13,7 s | userspace ~2,8 s; kernel+initrd 3,4–5,3 s |

The bottleneck of the 28 s was in userspace and FS, not in the kernel; the gains came from caches, systemd and services. Kavrion wins in kernel+init and total/wall; Linux in pure userspace. The 28 s and 3,8 s figures are different configurations.

Optimizations: ext4 `dir_cache` (LRU 16.384) and inode cache with weak references lowered `stat /usr/bin/ls` from 1,004 ms to 0,068 ms and `scandir+stat /usr/bin` from 1.365,6 ms to 186,7 ms; page cache with bypass, read-ahead, in-place ext4 with cached getdents/readdir and `timeout 0` were added.

Targets: trivial syscall ~0,66 µs (< 1 µs in QEMU); boot to rootfs < 5 s (~3,8 s in KVM); `cyclictest` p99 < 1 ms. A regression > 10 % per release forces investigation; automatic guards are missing for all metrics.

Performance is judged by per-subsystem budgets (alloc/reclaim, scheduler, FS, IRQ, IPC) and CI guards, not by a single boot. Rux publishes scheduler latencies (pick 89–98 ns, lock 241–273 ns, context switch 1,23 µs) and gates; Ferrite tests up to 24 CPUs with run queues and tickless. An hours-long soak with 4 CPUs and zero panics measures stability, not speed; both axes count, and optimizing without a profile usually improves the wrong part.

## 5. Test pyramid, suites, builds and smokes

A requirement without a test is not implemented; quality is measured with executable milestones, covered regressions and reproducible evidence.

| Level | What it tests | Where | Evidence |
|---|---|---|---|
| 1 | Pure logic: FS, parsers, allocators, ABI, network | Host | `cargo test`, property tests |
| 2 | Syscalls and ABI against Linux | Host and guest | fixtures, differential, LTP/strace |
| 3 | Boot, initramfs, shell, systemd, login | QEMU/OVMF | smokes and serial logs |
| 4 | Packages, network, Mesa/Wayland, KBI | QEMU/OVMF | xpm, NetworkManager, smokes |
| 5 | Installation and installed system | QEMU/OVMF | xinstall, cidata, E2E |
| 6 | Stress, chaos, formal, hardware, performance | Host, QEMU, lab | SMP, power-cut, soak, Loom/Kani/Miri |

The pyramid responds to cost: host tests catch parsers, allocators and layouts; QEMU/OVMF smokes cover boot and integration; hardware and soak are reserved for what cannot be simulated. Ferrix separates pure logic into `src/lib` for fuzz, Miri and Loom; Ferrite integrates SMP lockdep and differentials. Without a negative control and a log, a test does not accredit what it covers.

Host checks: `cargo fmt --check`, `cargo test --workspace --offline -- --test-threads=1`, `cargo clippy --workspace --all-targets --offline -- -D warnings`, UEFI clippy (`--features uefi --bin kernel-uefi` target `x86_64-unknown-uefi`) and `cargo check --target x86_64-unknown-none`; without `--all-features`.

| Suite (2026-12-19) | Result |
|---|---|
| Workspace | 2797 run, 0 failures, 1 ignored |
| `kernel-packaging/tests/run.sh` | green (≥204 checks before) |
| `mkxiso` / `xpm` / `xpkg` / `xpm-aur` | 729 rootless / 585 / 335 / 83 |
| `sb-sign-test` | omittable without tools; do not count as green |

Earlier cuts (2026-12-17): kernel 940, kernel-fs 340, kernel-abi 45, ext4-ro 31; the total rose to 2592 and then 2797.

Builds: kernel `x86_64-unknown-none --release`, UEFI stub `--features uefi`, image/ESP `xtask image`, run/capture `xtask run`/`screenshot`, sources `xtask dist`. Release is mandatory for F6 (debug ~3× slower); changes in fixtures require rebuilding the initramfs.

QEMU/OVMF smokes: `boot-smoke`, `matrix-smoke`, KMA, filemap, PTY, Mesa, Wayland, sandbox, high, TPM and Secure Boot. The matrix crosses KVM/TCG; CPUs 1/4/8; RAM 512 MiB/4/16 GiB; OVMF UEFI, TPM or Secure Boot; virtio-blk/NVMe/AHCI disk; virtio-input/xHCI/PS/2 input; virtio-net/e1000e/r8169 network; virtio-gpu 2D/headless/GOP GPU; release/debug build; boot kernel+initramfs, KBI+systemd-boot or UEFI/BIOS ISO.

## 6. Differential ABI, chaos, formal verification and reproducibility

Differential ABI runs the same binary or operation on Linux host and guest and compares output, `errno`, structs and effects; it is the pattern of Ferrite (`compare.sh`), Lynux and OchraOS. Each divergence is recorded (Rux: 38 entries); LTP-style suites (`syscalls/`, `fs/`, `mm/`, `sched/`) serve as a *forcing function* (Rux: 1.139/1.869 LTP and 2.706 cases). They are complemented by `strace`, fixtures and `#[repr(C)]` tests.

Bugs that teach: poll/epoll completions in the thread's slot instead of the leader's caused GLib/NetworkManager failures and false `POLLNVAL`; `/proc/status` without signal masks broke systemd; `brk` shrink corrupted PID 1's heap; Static-PIE `execve` required ET_DYN without `PT_INTERP` and auxv; `mremap` was necessary for Mesa/LLVM.

Stress, chaos and formal: `cargo-fuzz` covers ELF, cpio, ext4, network, ACPI and ioctl parsers, with corpus and regressions; syzkaller awaits a stable L2/L3 surface. Fault injection touches allocation, IRQ, DMA and FS, with QEMU killed during writes and `e2fsck`/mount checking; SMP stress covers locks, migration, IPIs and TLB shootdown. Ferrix verifies btrfs with `btrfs check` after hundreds of QEMU cuts. Loom and SPIN model PI mutexes, timers, locks and scheduler (Rux: 8 Loom and 4 SPIN); Kani, CBMC and Miri attack `unsafe`, refcounts, page tables and parsers (Rux: 164 Kani; Ferrite: Loom/Kani/CBMC); soak demands hours with 4 CPUs and zero panics (Rux: 2.100 s for GNOME).

Formal priority follows the cost of failure: futex, PI mutex, page tables, timers and allocators before the whole kernel. Kani and CBMC test `unsafe` and refcounts; Loom and SPIN explore small interleavings; Miri detects `undefined behavior`; fuzzing covers untrusted input. Models must stay close to the code.

Reproducibility: offline build with `vendor/` and `rust-toolchain.toml`; `SOURCE_DATE_EPOCH`; reproducible timestamps in mksquashfs, invariant serial/volume ID in FAT, deterministic tar/cpio, deterministic PE/GRUB SBAT and compared double build; SBOM (`pkglist`, `sbom.spdx.json`), SHA-256/512, GPG/CMS/PE signatures, Secure Boot and TPM. Release keys outside the repository; laboratory keys are not production keys.

## 7. Definition of done, reporting and comparative evidence culture

An operational definition of done requires clean format; green tests of the workspace or affected crate; clippy without warnings and UEFI and `x86_64-unknown-none` clippy/check; affected smokes and F6 release; updated documentation; security checklist without size, `unsafe` or dependency violations; and linked evidence (logs, commands, results). Reporting includes changed files, APIs, tests, `check`/`test` result, lint, smokes with command, profile, acceleration, timeout and log, limitations, deferred work and documentation.

The comparative culture distinguishes the mature ones: Rux publishes an `unsafe` budget with a gate, 1.190 host tests (118 property suites), 164 Kani, 8 Loom, 4 SPIN, nightly Miri, LTP, 38 divergences and a GNOME soak; Ferrite has 9 suites (ABI, network, ext4/JBD2, USB, SMP lockdep, parsers, Loom/Kani), `compare.sh`, `selfhost.sh`, fuzzers, soak and netconsole; Ferrix verifies stages with negative controls, fuzz/Miri and `btrfs check` after hundreds of cuts; Asterinas uses OSDK, `ktest` and xfstests; Moss, 230+ tests and `usertest`. The negative control is method: break the check and see that the test fails.

Publishing limits is part of the evidence: credible projects declare what is not finished. Without limits or logs, spectacular figures lose trust; reproducibility weighs more than magnitude. In Kavrion its figures hold for the indicated snapshots.

## 8. Case study: Kavrion and X

Validation status as of 2026-12-20:

| Area | Latest evidence |
|---|---|
| Host workspace | 2797 tests, 1 ignored; fmt/clippy clean (2026-12-19) |
| Tools | xpm 585, xpkg 335, xpm-aur 83; mkxiso 729; packaging green |
| ISO boot | UEFI GRUB verified; live kernel shows Linux version |
| Online autoinstall | 41 core packages and 42 with `cowsay`, `KAVRION_INSTALL_DONE`, X identity |
| Full + Hyprland | 111 packages, 117 checks; not repeated on 2026-12-20 ISO |
| Installer / hardware | interactive pending in VM; hardware and GPU outside the MVP |

E2E: the historical offline install installed core with ~210 packages (36 mandatory) in ~46–58 s and booted in ~28 s; the online ISO of 2026-12-20 closed core with 41 and core+`cowsay` with 42 up to `KAVRION_INSTALL_DONE` with X identity; the previous `full`+Hyprland (111 packages, 117 checks, AUR) was not repeated. The installed system is tested by booting the disk with UEFI/OVMF (systemd-boot → KBI → Kavrion → initramfs → ext4 → systemd → login) and verifying identity, `systemctl --failed`, `journalctl -b`, network and shell, including the signal mask regression in `/proc/<pid>/status` (`SigPnd/ShdPnd/SigBlk/SigIgn/SigCgt`).

Open limits: interactive installer, visible branding without "Linux", physical hardware, accelerated GPU, bit-for-bit reproducibility, release signing, physical TPM and repetition of `full` on the current ISO.

## Conclusions

Measuring and validating are part of kernel design: they require a fixed scenario, separated phases, repetition, logs and fair comparison. The binary is moderate, the boot bottleneck was in FS and userspace, and caches dominated the improvement; performance targets must become automatic guards. Mature validation combines host tests, differential ABI, QEMU/OVMF smokes, E2E, chaos, fuzzing, formal models, reproducibility and real hardware. Kavrion covers host, smokes and online E2E; it lacks a broad differential suite, LTP/xfstests, long soak, physical hardware, signing and full reproducibility.

---

*Series «The Frontier of the Kernel»: [index](../introduccion-y-metodo/) · previous: [Boot, packaging and lifecycle — The Frontier of the Kernel — IX](../arranque-empaquetado-e-instalacion/) · next: [State of the art: Rust kernels — The Frontier of the Kernel — XI](../estado-del-arte-kernels-rust/).*
