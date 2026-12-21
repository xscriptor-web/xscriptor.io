---
title: "Graphics and the Wayland session — The Frontier of the Kernel — VIII"
description: "Study of the graphics stack and Wayland: DRM/KMS, GEM, dma-buf, evdev, Mesa llvmpipe, session, desktop requirements, testing, comparison and the Kavrion case."
keywords: ["DRM/KMS", "GEM", "dma-buf", "Wayland", "evdev", "Mesa llvmpipe", "wl_shm", "logind", "libinput", "framebuffer", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 8
categories: ["Technology", "Research", "Operating systems", "Graphics"]
image: "/images/blog/nucleo-frontera-8.webp"
---

# Graphics and the Wayland session — The Frontier of the Kernel — VIII

## Summary

This part studies the graphics stack and the Wayland session as a boundary between generic kernel interfaces and compositor policy. It reviews layers, DRM/KMS, GEM, dma-buf/PRIME, render nodes, console, evdev, Mesa llvmpipe, session with `wl_shm`/logind/D-Bus and per-layer requirements for non-Linux kernels. It compares Ferrite, Rux, Zinnia, Ferrix, SaeOS, Asterinas, justOS, Scarlet and FreeTNU (2026-12-18 snapshot) and bounds Kavrion to the 2026-12-20 cut-off.

## 1. Kernel/userspace separation and policy of generic interfaces

The kernel does not implement Wayland: it exposes generic mechanisms (DRM/KMS, evdev, memfd, epoll, futex, AF_UNIX) and leaves D-Bus, logind and seat in userspace. The policy avoids compositor-specific code: any standard Wayland session (Hyprland, Sway, labwc, Weston, KDE Plasma, GNOME) must be installable with packages and start as a normal session; Hyprland, Quickshell or equisdots are optional tests, not dependencies of the kernel or the base image. A failure is fixed in the generic interface, not with per-compositor patches. The base image does not include a desktop by default; native NVIDIA/Linux KABI remains outside the MVP (`nvidia.ko`, LinuxKPI, DKMS), with GOP or passthrough as paths.

The comparison confirms the boundary: Ferrix keeps `hyprix` and `yserver` in userspace; Scarlet translates Wayland to SWS with an unprivileged `wayland-bridge`; SaeOS uses Sway; Zinnia, Weston and XFCE; justOS keeps its own desktop and a stock client. Redox/Orbital changes the protocol, not the mechanism/policy separation.

## 2. Graphics stack architecture

```text
Applications / compositor / toolkits (GTK, Qt, Chromium)
  -> libwayland / EGL / GLES / Vulkan / libxkbcommon / fonts
    -> Mesa (llvmpipe or GPU driver) + libdrm + GBM + libinput + libseat
      -> Wayland socket, D-Bus, udev, logind/seat, DRM/KMS, evdev, memfd
        -> kernel: DRM core, virtio-gpu 2D, input, VFS/sysfs, IPC
          -> hardware: virtio-gpu, GOP/framebuffer, real GPU (outside the MVP)
```

The Wayland socket is `AF_UNIX` with messages and buffer descriptors; D-Bus coordinates session and services; libdrm sends ioctls to `/dev/dri`; GBM allocates buffers; Mesa chooses llvmpipe or GPU driver; libinput reads evdev and enumerates via udev/`sysfs`; libseat talks to logind/seatd for permissions and VT; memfd and shm transport pixels. The kernel controls modeset, memory, synchronization, input and events. The minimal software path is DRM dumb buffers or framebuffer + evdev + memfd/shm + epoll/timerfd + logind/seat or direct VT + D-Bus; acceleration adds render node, GBM/EGL, dma-buf/PRIME, syncobj and GPU driver.

ABI breadth does not replace the stack: DragonOS and KontsnorOS use framebuffer without DRM/Wayland; FreeTNU makes X11 work with framebuffer and blocks Plasma Wayland due to DRM/KMS, render node, memfd, timerfd/signalfd, inotify, uevents and seat; StarryOS uses Xorg fbdev + evdev + dwm; Asterinas maintains Xorg modesetting + llvmpipe with Wayland open.

## 3. DRM/KMS, GEM and graphics memory

DRM/KMS manages `/dev/dri/card0`, master/drop master, resources (CRTC, encoder, connector, properties and blobs), modes and presentation. Legacy modeset (`SETCRTC`, `PAGE_FLIP`) covers simple tests; KWin and wlroots require atomic commits. `ADDFB2`/`RMFB` and dumb buffers (`CREATE_DUMB`, `MAP_DUMB`, `DESTROY_DUMB`) provide CPU-mappable memory for software rendering. GEM manages handles, `mmap` and close; PRIME/dma-buf shares buffers between processes and devices and supports `linux-dmabuf`; syncobj adds explicit synchronization; render nodes (`renderD128`) allow rendering without being master. Page flip/vblank events must arrive via `poll`/eventfd, and VT allows switching sessions. The software path uses dumb buffers, GEM and shm; render node, GBM/EGL, dma-buf/PRIME and syncobj belong to the accelerated path.

Ferrite is the most complete recipe: DRM/KMS/GEM, syncobj, fbcon/simpledrm and optional NVIDIA OpenRM/nvdriver stack, separated by features. Zinnia integrates DRM, evdev and fbcon and runs Weston/XFCE in QEMU and on a ThinkPad E14 G7. Asterinas maintains `aster-drm` (DRM core, `/dev/dri`, GEM dumb, KMS); Xorg modesetting and llvmpipe work, Wayland remains in issue #4070 (2026-10-24) and dma-buf/PRIME in PR #4518 (2026-12-17). justOS translates DRM and tests a stock client; SaeOS runs Sway/foot over software virtio-gpu; FreeTNU lacks DRM/KMS and render node.

## 4. Console, input, seat and enumeration

Serial text console and UEFI GOP framebuffer act as `fbcon` for early messages and emergencies, and work on systems without a compositor or for visual debugging; Zinnia adds font and ANSI parser, Ferrite uses fbcon/simpledrm. They do not replace DRM/KMS in a graphical session.

Input is evdev at `/dev/input/event*`: per-descriptor queues, timestamps and `EV_SYN`. `EVIOCG*` reports id, name, key, relative and absolute bits; LED and force feedback are optional. `poll`/`epoll` wake libinput/libseat for keyboard, mouse and tablet; `libxkbcommon` is userspace and needs mmap, keymaps and fonts. PS/2 and xHCI HID are real paths and require covering libinput ioctls.

Enumeration uses `/sys/class/input`, `/sys/class/drm`, `/sys/class/tty`, `uevent` and devtmpfs; udev computes `ID_INPUT` and `ID_PATH`. logind or seatd provide `VT_SETMODE`, `KDSKBMODE`, `VT_ACTIVATE`, `VT_EVENT`, `uaccess` ACLs for `/dev/dri/*` and `/dev/input/*`, and sockets in `$XDG_RUNTIME_DIR` with correct permissions.

## 5. Mesa llvmpipe and software rendering

llvmpipe is Mesa's LLVM-based software rasterizer: it provides OpenGL/EGL without a GPU and allows validating a desktop in QEMU with virtio-gpu 2D. It does not need a render node or GPU, but it requires `mremap` (Mesa/LLVM), writable shared memory (`MAP_SHARED|PROT_WRITE` on tmpfs), `memfd_create`+sealing, epoll/eventfd/timerfd, futex, threads, `mmap` of large files, TLS and signals. The llvmpipe closure can occupy hundreds of MiB of `PT_LOAD` (`libLLVM`, `libgallium`, `libicudata`), so the user window and heap must be sized.

The software path is enough to start sessions: Zinnia runs Weston/XFCE without acceleration; Ferrite starts from llvmpipe + `wl_shm`; SaeOS uses software Sway/foot; Asterinas validates Xorg with llvmpipe; justOS checks pixels with a stock client. It does not validate GPU drivers, dma-buf/PRIME, syncobj, `linux-dmabuf` or performance.

## 6. Wayland session and desktop services

A Wayland session combines a socket in `$XDG_RUNTIME_DIR`, `wl_shm` buffers in memfd/shm with sealing, epoll, `xdg-shell`/`xdg-decoration` and compositor. systemd --user, user/system D-Bus (dbus-broker), logind with seat, user-manager, user-bus, journald, udev, portals (`xdg-desktop-portal`, `-gtk`, `-hyprland`), PipeWire/WirePlumber and XWayland operate. Their failures usually reveal ABI bugs in credentials, inotify, cgroups, ACLs or timers.

weston-headless, `wayland-info` and a `wl_shm` client test plumbing, not a product desktop. Rux runs GNOME Shell Wayland (Ubuntu 22.04/24.04, systemd 255) on x86_64 and riscv64; Ferrite packages labwc/wlroots, foot, fuzzel, thunar and Chromium with PKGBUILDs; Zinnia uses Weston/XFCE; Ferrix offers `hyprix` and `yserver`; SaeOS uses multi-VT Sway; justOS packages Debian over JustFS; Scarlet isolates the translation in `wayland-bridge`; FreeTNU has working X11 and Plasma Wayland blocked.

## 7. Requirements for Wayland/X11 on a non-Linux kernel (layers 0–3)

| Layer | Requirements | Role |
|---|---|---|
| Layer 0 — ABI plumbing | ELF64, `ld.so`, `PT_INTERP`, static-PIE, auxv; `memfd_create`+sealing, `/dev/shm`; shared `mmap`, `msync`, `mprotect`, `mremap`; epoll/poll, eventfd/timerfd/signalfd; futex, threads, TLS, signals, siginfo/altstack; AF_UNIX with `SCM_RIGHTS`, `SO_PEERCRED`, abstract sockets; inotify; `openat2`/`statx`; `prctl`, capabilities, seccomp; permissions in `$XDG_RUNTIME_DIR` | Base for glibc, libwayland, Mesa, Qt and GLib |
| Layer 1 — DRM/KMS | `card0` with `VERSION`, caps, master; CRTC/encoder/connector/props/blob; `ADDFB2`/`RMFB`, dumb buffers, GEM, mmap; legacy + `ATOMIC`; master/VT (`VT_SETMODE`, `KDSKBMODE`, `VT_ACTIVATE`, `VT_EVENT`); render node, GBM/EGL, dma-buf/PRIME, syncobj; page flip/vblank via `poll`/eventfd | Software rendering and presentation; acceleration with GPU |
| Layer 2 — Input, seat and udev | evdev and libinput ioctls; `/sys/class/input`, `drm`, `tty`; `uevent`; `ID_INPUT`, `ID_PATH`; logind/seatd, `/dev/tty*`, `VT_*`, `uaccess` ACL; `libxkbcommon` in userspace | Input, session switching and permissions |
| Layer 3 — Session and services | systemd --user, user/system D-Bus, `XDG_RUNTIME_DIR`, `XDG_SESSION_TYPE=wayland`, `/run/user/1000`, PAM/logind, journald, portals, PipeWire/WirePlumber, XWayland | Turning plumbing into a desktop |

The checklist synthesizes FreeTNU, Zinnia, Ferrite, Rux, Ferrix, Scarlet, justOS, SaeOS, Asterinas and Kavrion. It is cumulative: without layer 0 clients do not start; without DRM/KMS there is no presentation; without input/seat there is no interaction; without services there are no portals, audio or X11. The software minimum uses dumb buffers, evdev, memfd/shm, epoll/timerfd, logind/seat or direct VT and D-Bus.

## 8. Testing strategy and failure signatures

Validation happens in six steps: host tests of DRM structs, ioctls, VFS and sockets; kernel smokes (`drm`, `gpu`, `input`, `fbcon`, `compositor`, `mesa`, `wayland`); stock Wayland client against libwayland-client, libxkbcommon, `xdg-shell` and `xdg-decoration` that creates a `wl_shm` surface, injects input and verifies pixels without depending on a compositor; optional compositor matrix (Sway/wlroots, Weston, labwc, KDE Plasma, GNOME) where each failure is fixed in the generic ABI; hardware/modeset (virtio-gpu, bochs/simpledrm, physical GOP, VT, XWayland); and hours-long soak with 4 CPUs without panics or leaks. Each test records profile, acceleration, CPUs, RAM and log, with differential ABI against Linux and negative controls.

| Symptom | Probable cause |
|---|---|
| `DRM_IOCTL_MODE_*` returns `ENOTTY`/`EINVAL` | Missing or incorrect DRM ioctl or property |
| Compositor exits due to lack of GBM/EGL/render node | No hardware GL available; use llvmpipe/`wl_shm` |
| libinput does not see devices | Missing evdev ioctls, `sysfs`, `uevent` or permissions |
| logind rejects session or seat | D-Bus credentials, `/proc`, VT ioctls, cgroup or ACL |
| inotify loses changes | Incomplete `(fs_id, ino)` key, `CLOSE_WRITE` or `MOVED_*` |
| timerfd/eventfd lose wakeups | Timer delivery or incorrect epoll edge |
| D-Bus/GLib crashes | AF_UNIX/`SCM_RIGHTS` credentials or poll completion in wrong slot |
| Black screen after modeset | Missing `PAGE_FLIP`/event, master/VT or presentation path |

## 9. Production gaps and comparison between kernels

Common gaps are: full atomic with page flip/vblank; render node, GBM, dma-buf/PRIME, syncobj and `linux-dmabuf`; Intel/AMD/NVIDIA GPU drivers outside the MVP (GOP, simpledrm or passthrough); device ACLs/xattrs for logind/seat/portals, with limits in polkit/journal; PipeWire audio and Bluetooth as ABI users; reproducible compositor matrix with screenshots and soak.

| Project | Evidence and approach | Lesson |
|---|---|---|
| Ferrite | labwc/wlroots, foot, fuzzel, Chromium; DRM/KMS/GEM, syncobj; optional NVIDIA OpenRM | Software→hardware recipe and Arch packaging |
| Rux | GNOME Shell Wayland on Ubuntu 22.04/24.04 (x86_64, riscv64); GNOME boot with 4 CPUs | Full session as a quality gate |
| Zinnia | Weston and XFCE in QEMU and ThinkPad E14 G7; DRM, evdev, fbcon | Wayland/X11 without acceleration on real hardware |
| Ferrix | `hyprix` (Hyprland-like config), `yserver` X11, ring 3 drivers | Compositor in userspace and generic boundary |
| SaeOS | Sway + software foot over virtio-gpu, multi-VT | Minimal recipe; AGPL-3.0-only |
| Asterinas | `aster-drm`, Xorg modesetting + llvmpipe; Wayland open (#4070), dma-buf PR #4518 | DRM in framekernel; dma-buf/PRIME for hardware |
| justOS | `wl-test` with stock client and pixel verification | Compositor-independent test |
| FreeTNU | Working X11; Plasma Wayland blocked by gap list | Practical requirements checklist |
| Scarlet | `wayland-bridge` in userspace translates to SWS | Isolate protocol translation |

## 10. Case study: Kavrion and X

Kavrion applies the policy of section 1: generic Linux interfaces, no compositor code, standard sessions installable with xpm, Hyprland/Quickshell/equisdots as optional tests, no default desktop and native NVIDIA outside the MVP (GOP or passthrough). The console combines serial text and UEFI GOP framebuffer as `fbcon` for early messages and emergencies.

In DRM/KMS, `/dev/dri/card0` is exposed via virtio-gpu; the DRM core is in `repos/kernel/src/drm/` and `repos/kernel-gfx/src/drm/`. Implemented or validated: `VERSION`, `GET_CAP`, `SET_CLIENT_CAP`, `SET_MASTER`/`DROP_MASTER`, enumeration `GETRESOURCES`/`GETCRTC`/`GETENCODER`/`GETCONNECTOR`, properties (`GETPROPERTY`, `GETPROPBLOB`, atomic), `ADDFB2`/`RMFB`, `CREATE_DUMB`/`MAP_DUMB`/`DESTROY_DUMB`, GEM handles and `mmap` offsets. Legacy `SETCRTC`/`PAGE_FLIP` and part of `ATOMIC` work; full atomic coverage and master/VT (`AUTH_MAGIC`, gamma, logind/seat, VT switching) remain in evolution. Render node `/dev/dri/renderD128`, dma-buf/PRIME and syncobj remain outside the software path, necessary for acceleration and `linux-dmabuf`. virtio-gpu covers 2D commands (`GET_DISPLAY_INFO`, `RESOURCE_CREATE_2D`, `TRANSFER_TO_HOST_2D`, `RESOURCE_FLUSH`, `SET_SCANOUT`); virgl/venus 3D remain outside.

Input uses virtio-input and evdev (`/dev/input/event*`) with per-descriptor queues, timestamps and `EV_SYN`; `EVIOCG*` covers id, name, key/relative/absolute bits and optional LED/FF, integrated with `poll`/`epoll`, libinput/libseat and keyboard, mouse and tablet. PS/2 and xHCI HID are real paths and require verifying libinput ioctls.

Mesa llvmpipe is validated with `mesa-smoke` (LLVM, correct test pixel). It requires `mremap`, writable shared memory (`MAP_SHARED|PROT_WRITE` on tmpfs), `memfd_create`+sealing, epoll/eventfd/timerfd, futex, threads, `mmap` of large files, TLS and signals; it does not need a render node or GPU. Its closure can occupy hundreds of MiB of `PT_LOAD` (`libLLVM`, `libgallium`, `libicudata`); historically the user region was enlarged to 1 GiB and the UEFI heap to 512 MiB. `wayland-smoke` with `WAYLAND_SMOKE_SHIM=0` validates systemd --user, user/system D-Bus (dbus-broker), logind/seat, user-manager/user-bus, weston-headless, `wayland-info`, `wl_shm` and a test client; it demonstrates infrastructure, not a product desktop. As an optional real case, Hyprland + Quickshell + XWayland was tested with autostart, layers, keyboard/mouse/tablet, cursor and capture, masking `swayosd-libinput-backend` when appropriate.

Gaps: full atomic with page flip/vblank; render node, GBM, dma-buf/PRIME, syncobj and `linux-dmabuf`; real GPU drivers outside the MVP; device ACLs/xattrs for logind/seat and portals; audio/Bluetooth; reproducible compositor matrix with capture; `EPOLLET` precision, `rseq`/robust list debt, review of `CLOSE_WRITE`/`ftruncate`, sealing and umask/inheritance.

## Conclusions

The graphics stack separates mechanism and policy: the kernel provides DRM/KMS, buffers, synchronization, evdev and IPC; compositor, Mesa and services live in userspace. DRM/KMS with dumb buffers, evdev, memfd/shm and seat are enough to validate a software desktop with llvmpipe and `wl_shm` (Zinnia, Ferrite, SaeOS, justOS, Asterinas). Acceleration requires render node, GBM/EGL, dma-buf/PRIME, syncobj and GPU drivers, a leap that Ferrite and Ferrix illustrate. Kavrion covers a generic session, llvmpipe and part of DRM/KMS; its atomic, synchronization and GPU gaps mark the distance to production.

---

*Series «The Frontier of the Kernel»: [index](../introduccion-y-metodo/) · previous: [Networking, drivers and hardware — The Frontier of the Kernel — VII](../red-drivers-y-hardware/) · next: [Boot, packaging and lifecycle — The Frontier of the Kernel — IX](../arranque-empaquetado-e-instalacion/).*
