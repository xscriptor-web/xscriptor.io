---
title: "State of the art: Rust kernels — The Frontier of the Kernel — XI"
description: "Review of 25 Rust kernels with Linux ABI or their own desktop: comparative matrix, lessons from Ferrix, Ferrite, Rux, Zinnia and Asterinas, Wayland checklist and open gaps."
keywords: ["Rust kernels", "Linux ABI", "Wayland", "DRM/KMS", "framekernel", "microkernel", "formal verification", "IOMMU", "LTP", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 11
categories: ["Technology", "Research", "Rust kernels", "State of the art"]
image: "/images/blog/nucleo-frontera-11.webp"
---

# State of the art: Rust kernels — The Frontier of the Kernel — XI

## Summary

This part reviews which Rust kernels implement a Linux userspace ABI and/or run a real desktop, especially Wayland, and which decisions deserve study or avoidance. With a snapshot of 2026-12-18, it compares 25 projects and Kavrion/X as one more, synthesizes lessons from the main ones and assembles a Wayland checklist in four layers.

## 1. Research question, cut and criteria

The review crosses two axes: userspace ABI compatibility (Linux subset, Linux ABI as specification, own ABI or multi-ABI) and desktop capability (own Wayland compositor, stock client over DRM, X11, framebuffer or none).

The data are a snapshot of 2026-12-18 from repositories and public pages; licenses, stars and status change. No third-party kernels were run: their claims are those of their sources (code, documentation, Asterinas ATC'25 paper, Zinnia blog of 2026-10-21). The stars of that date —~5.218 in Asterinas, 0 in KontsnorOS, FreeTNU and Lynux— only indicate activity.

## 2. Comparative matrix

| Project | License | Style | ABI | Userland | Desktop / Wayland | Best lesson |
|---|---|---|---|---|---|---|
| **Ferrix** | MIT | Monolithic; ring 3 drivers with IOMMU | Linux/glibc subset | Own/Debian; btrfs; A/B | `hyprix` Wayland, `yserver` X11, GPU ring 3 | Userspace compositor; restartable drivers |
| **Ferrite** | MIT | `no_std` x86_64, UEFI, vDSO | Linux x86_64 ABI (glibc/musl) | Arch/AUR with PKGBUILDs | `labwc` + wlroots; DRM/KMS/GEM, syncobj, NVIDIA | DRM/KMS/GEM recipe; differential ABI; secure hardware |
| **Rux** | MIT | Monolithic multi-architecture Rust | Specified Linux ABI: 349 syscalls | Ubuntu 22.04/24.04 GNOME Wayland; OpenHarmony | GNOME Wayland x86_64/riscv64 | LTP, `unsafe` 1,16 % with gate, divergences |
| **Zinnia (Rust)** | BSD-3-Clause | Modular monolithic; ELF drivers in initrd | POSIX + Linux/BSD | Bootstrap Void/xbps | Weston + XFCE in QEMU and ThinkPad E14 G7 | Real Wayland/X11; toolchain costs |
| **Asterinas** | MPL-2.0 | Framekernel OSTD + safe services | 240+ syscalls; no Linux modules | AsterNixOS; self-host Nix/QEMU | `aster-drm`: GEM dumb, KMS, Xorg modesetting; Wayland and dma-buf open | Framekernel, typed device, overlayfs, OSDK |
| **Scarlet** | MIT | Rust kernel + modules; SHV hypervisor | Multi-ABI: native, partial Linux, Android, xv6 | Debian AArch64; OCI containers | Own SWS + userspace `wayland-bridge` | ABI over common objects; isolated bridge |
| **justOS** | GPL-3.0 | Monolithic Rust; own FS/GUI | Translated Linux ABI + Wine | Debian/JustFS (glibc, GTK3, Firefox) | Own CPU desktop; stock Wayland client | `wl-test` + capture; A/B 24 MiB |
| **StarryOS** | Apache-2.0 | Monolithic on ArceOS | Linux-compatible via ArceOS | Alpine rootfs | Xorg + fbdev + evdev + dwm | Subsystems in crates; Alpine rootfs |
| **SaeOS** | AGPL-3.0-only | Experimental Rust x86_64 | Enough for Sway/foot | Own image with libc++, Sway | Sway + foot, software virtio-gpu, multi-VT | Minimal software Wayland recipe; AGPL license |
| **DragonOS** | GPL-2.0 | Rust for cloud/sandbox | Linux ABI; Ubuntu 24.04 rootfs | Ubuntu 24.04; Docker/Cube Sandbox | Framebuffer/fbcon only | Cloud breadth (namespaces, cgroup2, seccomp, eBPF, nftables) |
| **KontsnorOS** | GPL-3.0 | Rust POSIX/Linux ABI | 150+ syscalls; Wine primitives | Arch/Alpine; containers | Framebuffer VRAM/fbdoom | Arch boots with ~150 syscalls; no DRM/Wayland |
| **OchraOS** | GPL-2.0-only (kernel; mixed SPDX) | Framekernel x86_64 UEFI, SMP, KASLR | Linux 6.12 target | Arch planned; A/B EROFS | Own OchraWM planned | Close to Kavrion; honest roadmap; license to review |
| **FreeTNU** | BSD-2-Clause | Unix-like Rust x86_64 | Own ABI | tsh, coreutils, tpkg, sysinstall | X11 works; Plasma Wayland blocked | Kernel checklist for Plasma Wayland |
| **Moss** | MIT | Asynchronous Rust kernel AArch64 | Linux AArch64 ABI, 109 syscalls | Arch AArch64, Alpine | None | `async fn`, `.interruptable()`, SMP EEVDF, 230+ tests |
| **Kerla / FTL** | Uncertain (verify) | Kerla: Rust Linux ABI; FTL: minimal kernel + OS layer | Linux compatibility | Initramfs/Docker; containers/unikernels | None | FTL separates Linux compatibility into userspace |
| **Redox** | MIT | Rust microkernel | Own ABI + relibc | Own userland, COSMIC, pkgutils | Orbital (not Wayland) | Cost of drivers/userspace in microkernel |
| **vibeOS** | MIT | Monolithic AArch64 without dependencies | Own ABI with handles/rights | Own userland (~259k lines) | Own compositor with damage tracking | 739 KiB kernel; clean object model; pixel/input tests |
| **Nyx** | Apache-2.0 | Rust OS x86_64 on real laptop | Own ABI | Own userland | Meridian + own Intel Gen9 GPU | Real GPU/Wi-Fi cost on physical hardware |
| **Lynux** | No license | Rust kernel x86_64 | Linux ABI; ext4, SMP | Ubuntu + server | None | Do not copy; differential test ideas |
| **rukernel** | GPL-2.0 | Planned Rust framekernel | Generated Linux 7.3 specification | — | Roadmap | ABI as data, differential oracle, Verus, TCB budget |
| **FluOS** | Apache-2.0 | Rust kernel x86_64 | Linux ABI for musl static (~100 syscalls) | zsh/oh-my-zsh/starship | Framebuffer console | Minimal ABI surface |
| **IRON OS** | GPL-3.0 | Rust kernel x86_64/x86-32/AArch64 | Linux ABI for binaries | Own runtime/shell/browser | `iron-desktop`, not Wayland | Own desktop versus ecosystem |
| **Rabbit** | GPL-2.0 | Rust kernel x86_64 | Runs Linux binaries | Own runtime | No desktop | Sandbox/application focus |
| **qunix** | Apache-2.0 | Monolithic Rust M0 | Planned Linux ABI | Planned | None | Linux drivers isolated in userspace with IOMMU |
| **Trames runtime** | GPL-3.0 | Kernel/OS layer in userspace over other OSes | Linux syscalls in userspace | Shared runtime | Userspace Wayland/Vulkan/media services | Alternative architecture, not bare metal |
| **Kavrion/X** | GPL-3.0-or-later/commercial | Rust framekernel; `unsafe` in `kernel-core`/arch | Linux x86_64 ABI; no KABI | Arch/X with xpm/policy/xinstall/ISO | Wayland smoke (DRM/KMS, evdev, llvmpipe), no full desktop | Bounded TCB, native packaging; DRM less mature |

## 3. Lessons from first-line projects

### 3.1 Ferrix: Linux personality and isolated drivers

Ferrix is a monolithic Rust kernel with boot 0–12 verified on x86_64, AArch64 and ARMv7-A and a native handle ABI (`Vmo`, `Channel`, `Port`, `Job`). Drivers run in ring 3: `devmgr` launches each one as a process with `IoMapping` per BAR, `Interrupt` bound to a `Port`, `Vmo` for DMA with mandatory IOMMU and `Channel` to the kernel; the data path uses shared rings, not request IPC, and `Job`s allow restarting a hung driver. `hyprix` is a userspace Wayland compositor with Hyprland-style configuration, `yserver` covers X11 for Steam/Proton, and btrfs RW in ring 3 is verified with `btrfs check` after hundreds of QEMU cuts. Lesson: compositor in userspace, generic kernel and separable Linux personality (`linux_abi=off`).

### 3.2 Ferrite: Arch/Wayland desktop recipe

Ferrite combines a x86_64 `#![no_std]` kernel, UEFI loader and vDSO (~60k lines) for x86-64-v3 (x2APIC, TSC-deadline, FSGSBASE, PCID, XSAVES, P/E). It tests kernel, VM and SMP up to 24 CPUs with per-CPU run queues, work stealing, tickless, VMAs in a B-tree, COW, buddy/slab, futex, POSIX signals, epoll/eventfd/timerfd/signalfd/memfd, AF_UNIX, glibc/musl ELF and 2048 PTYs. Its Wayland recipe is DRM/KMS/GEM, syncobj, fbcon/simpledrm and optional NVIDIA OpenRM/nvdriver stack; `ferrite-userland` packages `labwc` + wlroots with PKGBUILDs. `compare.sh` runs the same binary on Linux host and in Ferrite across nine suites; hardware policies (PCI blocklist, NVMe read-only until writes authorized, administrative allowlist) are a model for bring-up.

### 3.3 Rux: ABI as specification and verification

Rux treats the Linux ABI as a specification: 349 syscalls, ext4, proc/sys, binder, io_uring; ~454k lines, 557 files in `kernel/src` (~413k, 97 % Rust), x86_64/riscv64/aarch64. LTP 1.139/1.869 and 2.706 kernel cases. `unsafe` is 4.427 of 382.803 lines (1,16 %) in 21 audited files, with a machine gate and 412 `#![forbid(unsafe_code)]` files; it adds 164 Kani, 1.190 host tests, 8 Loom, 4 SPIN, nightly Miri and 38 recorded divergences. Its global queue scheduler has five classes (stop, deadline EDF+CBS, RT, fair, idle); pick 89–98 ns, lock 241–273 ns, context 1,23 µs. GNOME boot in 2.100 s with 4 CPUs and zero panics. Lesson: ABI conformance is managed with measurement, gates and a divergence log.

### 3.4 Zinnia: hardware evidence and criticism of Rust

Zinnia demonstrates Weston Wayland and XFCE X11 in QEMU and on a real ThinkPad E14 G7, with DRM/KMS, evdev, fbcon, ELF drivers shared from initrd, ACPI via uACPI and Limine boot. Its move to C23 (2026-10-21) documents Rust costs: Cargo/rustc for shared modules and own targets, dependence on nightly and `-Zbuild-std`, `alloc` without fallible allocations or in-place construction, kernel stacks ≥28 KiB (up to 128 KiB in debug), release cited at 14,60 s on Threadripper 9960X, ~7.390 files and 4,0 GiB build, and `dyn Trait` with interior mutability in VFS/DRM. It warns that less `unsafe` does not guarantee safety: synchronization, scheduler, VM and DMA are delicate. Lesson: hardware testing is valuable; warnings about stacks and vtables apply to every Rust kernel.

### 3.5 Asterinas: framekernel and typed device

Asterinas is the framekernel reference: OSTD confines `unsafe` (~14 % of the code in the ATC'25 paper) and services and drivers are written in safe Rust; 240+ Linux syscalls, four architectures (x86_64, aarch64, riscv64, loongarch64), more than 250k lines, OSDK and `ktest`. Notables are `CortenMM`, `aster-device` with typed model (`Driver<B>`, `ClassDevice<C>`, `Attr<D>`) and typed sysfs, and `aster-drm` with `/dev/dri`, GEM dumb and KMS, which enables Xorg with modesetting and llvmpipe. Native Wayland remains open (issue #4070, 2026-10-24) and dma-buf/PRIME is in progress (PR #4518, 2026-12-17). It adds overlayfs, mount propagation, new mount API, virtio-fs and self-host. Lesson: framekernel demands solid APIs; typed device reduces errors; dma-buf/PRIME is the basis of hardware `linux-dmabuf`.

### 3.6 Scarlet, justOS and SaeOS

Scarlet supports multiple ABI (native, partial Linux, Android, xv6) over common objects, with SHV hypervisor; `wayland-bridge` translates Wayland in userspace to its SWS compositor, isolating the translation in an unprivileged process. justOS translates the Linux ABI (static and dynamic glibc via `ld.so`), adds Wine and Debian packages on JustFS; its own desktop is drawn on CPU and a stock Wayland client is tested with Linux DRM. `test-wayland.sh` (`wl-test` + pixel capture) is a template independent of the compositor; the 24 MiB A/B with SHA-256/`BOOT.CTL` and the driver boot pack in a read-only volume are reusable. SaeOS gives the minimal recipe: Sway + foot on software virtio-gpu, multi-VT and Nix build; its AGPL-3.0-only limits reuse to ideas and design.

### 3.7 Other projects and specific contributions

StarryOS uses crates (`starry-process`, `starry-signal`, `starry-vm`) and runs Xorg with fbdev/evdev on Alpine. DragonOS covers cloud (namespaces, cgroup2, seccomp, eBPF) without DRM/Wayland; KontsnorOS boots Arch/Alpine with 150+ syscalls; FluOS serves musl static with ~100 syscalls. FreeTNU documents why it blocks Plasma Wayland: DRM/KMS, render node, memfd, timerfd/signalfd, inotify, uevents, seat. Moss uses blocking `async fn`, `.await`, prevents holding spinlocks across suspension and offers `.interruptable()`. vibeOS achieves a 739 KiB kernel and 10,8 MiB image, with handles/rights and a compositor with damage tracking. Nyx documents the cost of its own Intel Gen9 GPU and Wi-Fi; FTL moves Linux compatibility to userspace. OchraOS, rukernel and qunix explore framekernel, ABI as data with Verus and userspace drivers with IOMMU; Lynux lacks a license and Trames operates in userspace.

## 4. Accumulated Wayland checklist (layers 0–3)

### 4.1 Layer 0: ABI and plumbing

ELF64, `ld.so`, PIE/static-PIE and `auxv`; `memfd_create` with sealing, `/dev/shm`, writable shared `mmap`, `msync` and `mremap`; `epoll`/`poll` with `eventfd`, `timerfd` and `signalfd`; `futex`, threads, signals and TLS; AF_UNIX with `SCM_RIGHTS`, credentials, abstract sockets; real `inotify`, `openat2`/`statx`, `/proc`, `/sys`, `prctl`, capabilities and `seccomp`.

### 4.2 Layer 1: DRM/KMS and buffers

`/dev/dri/card0`, `VERSION`/`GET_CAP`/`SET_CLIENT_CAP`/master; `GETRESOURCES`, CRTC/encoder/connector, properties and blobs; `ADDFB2`/`RMFB`, dumb buffers, mmap and GEM handles; `SETCRTC`, `PAGE_FLIP`, events, atomic commit; master/VT (`VT_SETMODE`, `KDSKBMODE`, `VT_ACTIVATE`, `VT_EVENT`). Render node, GBM/EGL, dma-buf/PRIME and syncobj only for acceleration/`linux-dmabuf`; llvmpipe + `wl_shm` is enough to start.

### 4.3 Layer 2: input, seat and services

evdev and libinput ioctls; sysfs/uevent/udev, `/sys/class/input`, `/sys/class/drm`, `/sys/class/tty`; logind/seatd, permissions/ACL, `XDG_RUNTIME_DIR`; systemd --user, D-Bus, journald, portals, PipeWire and optional XWayland.

### 4.4 Layer 3: session and testing strategy

1. Host tests for structs, ioctl and ABI.
2. Generic Wayland smoke (logind/seat/weston-headless/`wl_shm`).
3. Stock Wayland client with `wl_shm`, `xdg-shell` and pixel capture, without coupling to the compositor.
4. Optional compositor matrix (Sway, Weston, labwc, KDE, GNOME) installed by packages.
5. Hardware/modeset matrix and prolonged soak.

## 5. Open gaps and opportunities

- **Native Wayland on a framekernel with a small TCB.** Asterinas does not have it yet; Kavrion/X only has a generic Wayland smoke and DRM less mature than Asterinas.
- **Installable sessions with Arch packages, a signed repository and an installer on a clean kernel.** Ferrite comes close with PKGBUILDs; Kavrion/X contributes xpm, policy, xinstall and online ISO.
- **Reproducible validation of a generic session with stock clients**, without coupling to a compositor.
- **Automatic accounting of `ENOSYS`** and triage of systemd, udev and NetworkManager logs.
- **ABI and filesystem conformance with LTP/xfstests** in a reproducible framework.
- **Common physical hardware.** Almost all are in QEMU or on one or two machines; Nyx, Ferrix and Zinnia are exceptions. dma-buf/PRIME and accelerated GPU remain the hard requirement.

## 6. Cross-cutting lessons and licenses

1. **Broad ABI does not give a desktop.** DragonOS, KontsnorOS, FreeTNU and FluOS run Linux software without DRM or Wayland; those that run a desktop master DRM/KMS, input, shm, AF_UNIX and seat.
2. **A small TCB is accredited with verifiable mechanisms.** Allowlists, machine gates, `unsafe` measurement and formal verification set Rux, Asterinas and Ferrix apart.
3. **Differential comparison with Linux is the most useful oracle.** Running the same binary or operation on host and guest detects semantic errors invisible to unit tests.
4. **Every claim needs a test that can fail** and a negative control that confirms it fails when the check is broken.
5. **Licenses condition reuse.** MIT, BSD and Apache-2.0 allow reuse with attribution and notices (Apache includes a patent grant); MPL-2.0 is per-file copyleft; GPL-2.0-only is incompatible with GPL-3.0-only; AGPL-3.0-only is strong copyleft even over the network; without a license there is no reuse. This is not legal advice.
6. **Credible projects publish limits.** The mature ones declare "not finished"; READMEs with headlines without tests, releases or logs are not evidence.

## 7. Sources and verification

Public sources consulted on 2026-12-18 (recheck licenses and status):

- **Ferrix:** https://github.com/ferrix-os/ferrix · https://ferrix-os.org
- **Ferrite:** https://github.com/lxe/ferrite · https://github.com/lxe/ferrite-userland
- **Rux:** https://github.com/topkernel/Rux · https://topkernel.github.io/Rux/en/
- **Zinnia:** https://github.com/zinnia-os/zinnia · https://zinnia-os.org · https://github.com/zinnia-os/bootstrap
- **Asterinas:** https://github.com/asterinas/asterinas · https://asterinas.github.io/book/
- **Scarlet:** https://github.com/petitstrawberry/Scarlet · http://scarlet-os.org
- **justOS:** https://github.com/justapps-it/justOS · https://justos.dev
- **StarryOS:** https://github.com/Starry-OS/StarryOS · https://github.com/arceos-org/starry-next
- **SaeOS:** https://github.com/sae-os/saeos · https://saeos.dev
- **DragonOS:** https://github.com/DragonOS-Community/DragonOS · https://dragonos.org
- **KontsnorOS:** https://github.com/Kontsnor/KontsnorOS · https://www.kontsnor.com
- **OchraOS:** https://github.com/Kocurowy96/OchraOS
- **FreeTNU:** https://github.com/tnuproject/freetnu
- **Moss:** https://github.com/hexagonal-sun/moss-kernel
- **Kerla / FTL:** https://github.com/nuta/kerla · https://github.com/nuta/ftl
- **Redox:** https://github.com/redox-os/redox · https://www.redox-os.org
- **vibeOS:** https://github.com/DimitriFourny/vibeOS
- **Nyx:** https://github.com/Asmodeus14/Nyx
- **Lynux:** https://github.com/Lyncredible/lynux
- **rukernel:** https://github.com/tamnd/rukernel
- **FluOS:** https://github.com/RodolfoBonis/FluOS
- **IRON OS:** https://github.com/macorredor270/iron-os
- **Rabbit:** https://github.com/NicolasBecasAzagra/Rabbit
- **qunix:** https://github.com/quinnjr/qunix
- **Trames runtime:** https://github.com/project-trames/trames-runtime

Documentation cited: `docs/desktop-kde-wayland.md` (FreeTNU), `docs/graphics/wayland-bridge.md` (Scarlet), `scripts/test-wayland.sh` and `scripts/linux/wl-test.c` (justOS), `docs/sway.md` (SaeOS), `docs/x11.md` (StarryOS); ATC'25, issues #2938, #3126, #4070 and PR #4518 (Asterinas); Zinnia's "Rewriting" blog (2026-10-21). Kavrion/X uses internal documentation without a public URL. CottonOS (https://github.com/aryansrao/CottonOS) is excluded due to low overlap and uncertain license.

## Conclusions

The evidence shows three results. First, several Rust kernels implement usable Linux ABI with different TCBs: monolith with differential verification (Ferrite), specification with LTP (Rux), Linux personality over objects (Ferrix) and framekernel (Asterinas). Second, Wayland or X11 with real clients is viable with DRM/KMS, input, shm, AF_UNIX and seat, with demonstrations on hardware (Zinnia), NVIDIA (Ferrite), own compositor (Ferrix) and minimal recipes (SaeOS). Third, no project combines a small TCB, accelerated Wayland, standard packages and broad reproducible validation.

dma-buf/PRIME and real GPU, session validation with stock clients, ABI/filesystem conformance in local frameworks, `ENOSYS` triage and physical hardware are missing. Future work must measure them with tests that can fail, comparison with Linux, published limits and compatible licenses.

---

*Series «The Frontier of the Kernel»: [index](../introduccion-y-metodo/) · previous: [Sizes, performance and validation — The Frontier of the Kernel — X](../tamanos-rendimiento-y-validacion/) · next: [Patterns, risks and open agenda — The Frontier of the Kernel — XII](../patrones-riesgos-y-agenda/).*
