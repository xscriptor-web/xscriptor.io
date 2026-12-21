---
title: "ABI, syscalls and compatibility — The Frontier of the Kernel — III"
description: "Analysis of the userspace ABI versus the KABI, of the Linux x86_64 contract —syscalls, structures, errno, ioctls, vDSO and ELF—, of the L0–L6 levels, the ENOSYS policy and differential verification."
keywords: ["userspace ABI", "KABI", "Linux x86_64 syscalls", "Linux compatibility", "L0–L6 levels", "ENOSYS", "vDSO", "ELF", "LTP", "differential testing", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 3
categories: ["Technology", "Research", "Operating systems", "ABI & compatibility"]
image: "/images/blog/nucleo-frontera-3.webp"
---

# ABI, syscalls and compatibility — The Frontier of the Kernel — III

## Summary

This part separates the userspace ABI from the internal KABI and decomposes the Linux x86_64 contract into its observable elements: syscall numbering, calling convention, `#[repr(C)]` structures, `errno`, flags, `ioctl`, signals, `futex`, pseudo-filesystems, netlink and ELF. The L0–L6 maturity levels, the honest error policy and divergence recording, the visible identity versus the compatibility identity, the call surface by areas and the verification methods are reviewed; the strategies of Rux, Ferrite, Zinnia, justOS, Scarlet, Asterinas and Ferrix are compared, and the Kavrion case is bounded. External data: 2026-12-18 snapshot; Kavrion: 2026-12-20 cut-off.

## 1. Userspace ABI and KABI: two distinct contracts

A kernel can execute Linux binaries without sharing code with Linux. What userspace observes —call numbers, register convention, structure layouts, error codes, flag semantics and side effects— constitutes the userspace ABI. The KABI is Linux's internal contract: organization of its structures, exported symbols and format of `.ko` modules. The first is stable and observable; the second changes between versions and forces the emulation of a foreign kernel model, with its memory model, locks and devices.

| Strategy | What it does | Examples | Main risk |
|---|---|---|---|
| Direct reimplementation of syscalls | Implements the native Linux interface on own objects | Ferrite, Rux, Asterinas, Kavrion | Broad surface and subtle semantics |
| Translation to native objects | Each Linux call is translated to own primitives | justOS, Scarlet | Double mental model; flags and errors |
| Personality layer | ABI module separate from the core | Scarlet (`abi-*`) | More tests and limits between layers |
| ABI as generated specification | Tables derived from Linux sources and a differential oracle | rukernel (design) | Dependence on the source and incomplete coverage |
| Own libc and ports | Builds its own userland | Ferrix (`ferrousli`), Redox (`relibc`) | Does not run the existing binary ecosystem without extra work |

Compatibility is measured by executing real programs such as glibc, bash, coreutils, systemd, NetworkManager, xpm, Mesa and compositors; the desktop exercises combinations of flags, errors and states that only appear under real load.

## 2. Elements of the Linux x86_64 contract

The contract is decomposed into verifiable pieces:

- **Numbering and dispatch.** Each syscall has a fixed number per architecture; on x86_64 Rux's tables rely on `asm-generic`. The table must match that of the system that compiled the binary, without reusing numbers for different semantics.
- **Calling convention.** The number travels in `rax`; the arguments, in `rdi`, `rsi`, `rdx`, `r10`, `r8` and `r9`; the return value, in `rax`. Calls are invoked with `syscall` and return via `sysret`. An error is communicated as a negative value in the range `-4095..-1`, not as a separate flag.
- **Structures.** Shared structures use `#[repr(C)]` and are contrasted with `size_of`/`offset_of` against the Linux x86_64 definition. Typed UAPI and a single conversion from internal `errno` to a negative return (Ferrite and Rux pattern) avoid silent divergences with glibc and systemd.
- **Errors and flags.** `EINTR`, `EAGAIN`, `EEXIST`, `ENOTTY` or `EINVAL` are part of the observable contract. Flags such as `O_CLOEXEC`, `O_NONBLOCK`, `SA_RESTART`, `CLONE_*`, `SO_*`, `RESOLVE_*`, `EPOLLET` and `EPOLLONESHOT` change behavior and cannot be ignored.
- **`ioctl`.** Each request is an encoded number; an unknown code must return `ENOTTY` and not a success or a generic error. A specific case is `SIOCOUTQ`, whose `ENOTTY` dbus-broker interprets as fatal.
- **Signals and `futex`.** Delivery, blocking, suspension, `siginfo`, alternate stack and handler return are contract; `futex` is the basis of pthreads and of compositors.
- **Pseudo-filesystems and netlink.** `/proc` and `/sys` are formatted text consumed by systemd, udev and NetworkManager; netlink requires ACK, `nlmsg_pid` and tolerance to padding. The ELF loader completes the picture.

## 3. Compatibility levels L0–L6

To order progress, a maturity scale is used based on the software the kernel is capable of executing. Each level adds interface and semantics; the steps are not interchangeable.

| Level | Objective | What it demonstrates |
|---|---|---|
| L0 | Static `busybox` | Basic syscalls, ELF loader, initramfs |
| L1 | `bash` and coreutils with glibc | TLS, vDSO, signals, `statx`, `/proc` |
| L2 | Package manager and network | Real filesystem, xattrs, sockets, TLS, GPG |
| L3 | systemd as PID 1 | cgroups, namespaces, netlink, new mount API |
| L4 | Desktop | DRM/KMS, input, Wayland/X11, software Mesa |
| L5 | Accelerated GPU | Real driver, firmware, render node |
| L6 | Linux/NVIDIA modules | Linux KABI, beyond the scope of most |

Comparative evidence fits the scale: KontsnorOS executes Arch/Alpine with 150+ syscalls and framebuffer, and FluOS covers static musl binaries with ~100 calls; Zinnia, Ferrite, Rux and Ferrix document Wayland or X11 sessions (L4); L5 requires GPU drivers with firmware, such as Nyx's Gen9 engine or Ferrite's optional NVIDIA stack; L6 implies loading Linux modules, which most Rust kernels do not assume.

## 4. Error policy, divergences and identity

The error policy follows three rules: return `-ENOSYS` for what is not implemented, never a false success; distinguish a correct stub from a dangerous approximation; and classify each `ENOSYS` observed in logs into implement, replace with the proper stub or document as benign. Each deliberate divergence from Linux is recorded with reason, impact, affected tests and date. Rux maintains 38 entries of that kind as institutional memory of compatibility.

Identity is separated into two layers. The compatibility layer is consumed by libc, systemd and scripts: `uname(2)` with `SYSNAME=Linux`, `/proc/version` and `/proc/sys/kernel/{ostype,osrelease,version}`. The distribution layer —`/etc/os-release`, `/usr/lib/os-release`, `/etc/issue`, MOTD and login— presents its own brand. Falsifying a Linux version to hide systemd warnings, such as the `old-kernel` taint caused by a `0.1.0` version, breaks identity trust; the right thing is to document the exception and keep the warning.

| Source | Typical consumer | Layer |
|---|---|---|
| `uname(2)` | libc, systemd, scripts | Kernel ABI |
| `/proc/version`, `/proc/sys/kernel/*` | userspace utilities | Kernel ABI |
| `/etc/os-release`, `/usr/lib/os-release` | login, distribution tools | Distribution |
| `/etc/issue`, MOTD | login console | Presentation |

## 5. Syscall surface by areas

| Area | Representative calls | Semantic requirement |
|---|---|---|
| Processes, threads and signals | `clone`/`clone3`, `fork`, `vfork`, `execve`, `wait4`/`waitid`, `pidfd`, `rt_sig*`, `signalfd` | `CLONE_*` flags, inheritance, `siginfo`, `SA_RESTART` |
| Memory | `brk`, `mmap`, `munmap`, `mprotect`, `mremap`, `madvise`, `msync`, `memfd_create` | COW, demand paging, sealing, coherence |
| Files and mounting | `openat`, `openat2`, `statx`, `getdents64`, `*at`, xattrs, `fsopen`/`fsconfig`/`fsmount`/`move_mount` | Resolution, permissions, atomicity |
| Network and IPC | `socket`, `AF_UNIX`, `AF_INET`, `AF_NETLINK`, `sendmsg`/`recvmsg`, `epoll`, `eventfd`, `timerfd` | Credentials, `SCM_RIGHTS`, edge-triggered |
| System, time and control | `uname`, `sysinfo`, `getrandom`, `clock_*`, capabilities, `seccomp`, `ioctl` | Identity, CSPRNG, filters |

Breadth does not equal desktop capability. DragonOS covers namespaces, cgroup2, seccomp, eBPF and netns without DRM or Wayland; Rux declares 349 syscalls, Asterinas more than 240, Moss 109 on AArch64 and KontsnorOS 150+, while desktop software depends on a very specific subset and on its exact semantics.

## 6. vDSO, time, ELF and pseudo-filesystems

A vDSO exposes `clock_gettime`, `gettimeofday`, `time` and `getcpu` in a data page shared between kernel and userspace, with a sequence protocol; if it does not exist, the equivalent syscalls must keep the result. Time is calibrated with TSC, HPET or LAPIC, and POSIX timers and `nanosleep` must be real, not busy waits.

The ELF64 loader must cover `PT_LOAD`, `PT_INTERP` for `ld.so`, PIE/`ET_DYN` with bias, static-PIE, `auxv` with `AT_RANDOM`, `AT_EXECFN`, `AT_PLATFORM` and `AT_SYSINFO_EHDR`, and an aligned initial stack. In pseudo-filesystems, `/proc` publishes real states, `/sys` offers symlinks, attributes and writable `uevent`, and `/dev` provides devtmpfs, consoles, PTYs and `/dev/shm`; it is not advisable to force read-only if systemd writes, and `statx` must report `STATX_ATTR_MOUNT_ROOT` with coherent `st_dev`/`st_rdev`.

## 7. Compatibility verification and errors that teach

Verification combines host tests for structures and parsers, guest tests for syscalls, differential comparison of the same binary on the host Linux and on the target kernel —output, `errno`, fields and effects— and subsets of LTP (`syscalls/`, `fs/`, `mm/`, `sched/`). Ferrite uses that comparison in `compare.sh`; Rux reports 1.139/1.869 LTP cases, 2.706 own cases and 38 recorded divergences; Moss uses `usertest`. `strace` and real logs indicate what to implement instead of guessing.

| Case | Cause | Lesson |
|---|---|---|
| `poll`/`epoll`/deadlines | Completion in the calling thread's slot | Associate the wait with the group leader (`resource_slot_for`) |
| `/proc/<pid>/status` | Empty `SigPnd`, `SigBlk` masks | Publish real state; systemd failed at boot |
| `brk` shrink | Did not release fully free frames | Heap corruption in PID 1 |
| `mremap` missing | Mesa and LLVM depend on it | `ENOSYS` triage guided its implementation |
| AF_UNIX | `SEQPACKET`, sockaddr without NUL, shallow `SCM_RIGHTS`, `SIOCOUTQ` with `ENOTTY` | dbus-broker and systemd-coredump demand the detail |
| Static-PIE and `ld.so` | `ET_DYN` without `PT_INTERP` without bias or complete `auxv` | `ldconfig` and dynamic glibc depend on it |
| Netlink ACK | Incorrect `nlmsg_pid` and padding | iproute2 and NetworkManager fail |

## 8. Comparison between approaches

| Project | ABI | Strategy and userland | Compatibility lesson |
|---|---|---|---|
| Rux | Linux as specification (349 syscalls) | Ubuntu 22.04 GNOME and 24.04 with systemd | LTP on guest, recorded divergences |
| Ferrite | Direct Linux x86_64 (glibc/musl) | Arch style with PKGBUILDs, labwc | Differential suite and self-host as stress |
| Zinnia | POSIX + Linux/BSD extensions | Own Void/XFCE-style bootstrap | Shared ELF modules and toolchain cost |
| justOS | Linux translation + Wine | Debian packages on JustFS | Test of stock Wayland client |
| Scarlet | Multi-ABI over common objects | Debian/Android bundles, `wayland-bridge` | Isolate translation in userspace |
| Asterinas | 240+ Linux syscalls, no Linux modules | AsterNixOS, OSDK | Framekernel; Wayland still open |
| Ferrix | Linux subset + native ABI | Own userland and Debian binaries | Linux personality separable to measure its cost |
| Moss | Linux AArch64, 109 syscalls | Arch/Alpine AArch64 | `async fn` in blocking syscalls |

## 9. Case study: Kavrion and X

Kavrion reimplements the Linux x86_64 userspace ABI and not the KABI; it does not load `.ko` modules. Identity lives in `kernel-abi/src/identity.rs`: `SYSNAME=Linux`, `PRODUCT=Kavrion`, `PRODUCT_VERSION=0.1.0`, `RELEASE=0.1.0-kavrion` and `VERSION=#1 Kavrion 0.1.0`, consumed by `uname(2)`, `/proc/version` and `/proc/sys/kernel/{ostype,osrelease,version}`. The distribution layer (`/etc/os-release`, `/etc/issue`, MOTD, login) shows X + Kavrion; the current policy removes "Linux" from the visible brand and reserves it for compatibility. systemd's `old-kernel` taint due to version `0.1.0` is accepted as benign and is not hidden with a fake version.

Dispatch is organized in `repos/kernel/src/syscall/` with subdirectories `fs/`, `fs_extra/`, `misc_extra/`, `net/`, `time/`, `xattr/` and `namespace/`, plus `numbers.rs` and `mount_api.rs`. ABI structures use `#[repr(C)]` with `size_of`/`offset_of` tests; user pointers and lengths are validated and copied with `copy_from_user`/`copy_to_user`; what is not implemented returns `-ENOSYS`, or `EINVAL`/`ENOTTY` when appropriate. Triage of logs `kernel: enosys NNN` classifies each case into implement, correct stub or benign; historical numbers are 25 (`mremap`), 81 (`fchdir`), 164, 221, 248, 251/252 (`ioprio_*`), 275 (`splice`), 303, 321, 326, 334, 437 (`openat2`), 463 and 467 (`open_tree_attr`), whose current status must be confirmed in `numbers.rs` and in recent logs.

| Level | Status 2026-12 in Kavrion |
|---|---|
| L0–L3 | Validated in QEMU, including systemd 262 as PID 1 |
| L4 | Partial: software Wayland with Hyprland/Quickshell as test case |
| L5–L6 | Outside the MVP |

The tests are host tests (structures, parsers, permissions, pure syscalls) and guest tests, with fixtures that run the same operation on host Linux and on Kavrion and compare output and `errno`, plus `strace` when available. The smokes cover systemd 262 up to multi-user/login, NetworkManager, dbus-broker, udev, sandbox, TPM/Secure Boot in QEMU/OVMF and KMA. Each divergence is linked to a test and each `ENOSYS` is classified. Declared limits: no KABI or `.ko`, partial `ptrace`, cases such as 467 documented as benign or not implemented, and a broad differential suite with LTP subsets and local xfstests still pending.

## Conclusions

Linux compatibility is an observable and cumulative contract: numbers, structures, flags, errors and effects must match even if the internal architecture differs. The separation between userspace ABI, KABI and distribution identity makes it possible to execute existing binaries without falsifying the brand or assuming Linux's internal model. The L0–L6 levels, the recording of divergences and differential verification turn compatibility into measurable evidence; the semantic failures in signals, `poll`, `brk`, `mremap` or AF_UNIX show that a broad interface is not enough if the details are not respected. It remains to compare LTP suites, xfstests and differential suites in a homogeneous way.

---

*Series «The Frontier of the Kernel»: [index](../introduccion-y-metodo/) · previous: [Organization models and the trust boundary — The Frontier of the Kernel — II](../modelos-de-kernel-y-frontera-de-confianza/) · next: [Memory, processes and IPC — The Frontier of the Kernel — IV](../memoria-procesos-e-ipc/).*
