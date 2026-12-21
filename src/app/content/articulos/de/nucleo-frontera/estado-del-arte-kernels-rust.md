---
title: "Stand der Technik: Rust-Kernel — Die Grenze des Kerns — XI"
description: "Überblick über 25 Rust-Kernel mit Linux-ABI oder eigenem Desktop: Vergleichsmatrix, Lehren aus Ferrix, Ferrite, Rux, Zinnia und Asterinas, Wayland-Checkliste und offene Lücken."
keywords: ["Rust-Kernel", "Linux-ABI", "Wayland", "DRM/KMS", "Framekernel", "Mikrokernel", "formale Verifikation", "IOMMU", "LTP", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 11
categories: ["Technologie", "Forschung", "Rust-Kernel", "Stand der Technik"]
image: "/images/blog/nucleo-frontera-11.webp"
---

# Stand der Technik: Rust-Kernel — Die Grenze des Kerns — XI

## Zusammenfassung

Dieser Teil prüft, welche Rust-Kernel eine Linux-Userspace-ABI implementieren und/oder einen echten Desktop ausführen, insbesondere Wayland, und welche Entscheidungen verdienen, untersucht oder vermieden zu werden. Mit Snapshot vom 2026-12-18 vergleicht er 25 Projekte und Kavrion/X als eines davon, fasst Lehren der wichtigsten zusammen und sammelt eine Wayland-Checkliste in vier Schichten.

## 1. Forschungsfrage, Schnitt und Kriterien

Die Überprüfung kreuzt zwei Achsen: Kompatibilität der Userspace-ABI (Linux-Teilmenge, Linux-ABI als Spezifikation, eigene ABI oder Multi-ABI) und Desktop-Fähigkeit (eigener Wayland-Compositor, Stock-Client auf DRM, X11, Framebuffer oder keine).

Die Daten sind Snapshot vom 2026-12-18 aus Repositories und öffentlichen Seiten; Lizenzen, Sterne und Status ändern sich. Es wurden keine Kernel Dritter ausgeführt: Ihre Aussagen sind die ihrer Quellen (Code, Dokumentation, ATC'25-Artikel von Asterinas, Zinnia-Blog vom 2026-10-21). Die Sterne dieses Datums — ~5.218 bei Asterinas, 0 bei KontsnorOS, FreeTNU und Lynux — zeigen nur Aktivität.

## 2. Vergleichsmatrix

| Projekt | Lizenz | Stil | ABI | Userland | Desktop / Wayland | Beste Lehre |
|---|---|---|---|---|---|---|
| **Ferrix** | MIT | Monolithisch; Treiber Ring 3 IOMMU | Linux/glibc-Teilmenge | Eigen/Debian; btrfs; A/B | `hyprix` Wayland, `yserver` X11, GPU Ring 3 | Userspace-Compositor; neu startbare Treiber |
| **Ferrite** | MIT | `no_std` x86_64, UEFI, vDSO | Linux-ABI x86_64 (glibc/musl) | Arch/AUR mit PKGBUILDs | `labwc` + wlroots; DRM/KMS/GEM, syncobj, NVIDIA | DRM/KMS/GEM-Rezept; differenzielle ABI; sichere Hardware |
| **Rux** | MIT | Monolithisch Rust multi-Architektur | Spezifizierte Linux-ABI: 349 Syscalls | Ubuntu 22.04/24.04 GNOME Wayland; OpenHarmony | GNOME Wayland x86_64/riscv64 | LTP, `unsafe` 1,16 % mit Gate, Divergenzen |
| **Zinnia (Rust)** | BSD-3-Clause | Modularer Monolith; ELF-Treiber in initrd | POSIX + Linux/BSD | Bootstrap Void/xbps | Weston + XFCE in QEMU und ThinkPad E14 G7 | Echtes Wayland/X11; Toolchain-Kosten |
| **Asterinas** | MPL-2.0 | Framekernel OSTD + sichere Dienste | 240+ Syscalls; keine Linux-Module | AsterNixOS; Self-Host Nix/QEMU | `aster-drm`: GEM dumb, KMS, Xorg modesetting; Wayland und dma-buf offen | Framekernel, typisiertes Gerät, overlayfs, OSDK |
| **Scarlet** | MIT | Rust-Kernel + Module; Hypervisor SHV | Multi-ABI: nativ, Linux partiell, Android, xv6 | Debian AArch64; OCI-Container | Eigener SWS + Userspace-`wayland-bridge` | ABI über gemeinsame Objekte; isolierte Brücke |
| **justOS** | GPL-3.0 | Monolith Rust; eigene FS/GUI | Übersetzte Linux-ABI + Wine | Debian/JustFS (glibc, GTK3, Firefox) | Eigener CPU-Desktop; Stock-Wayland-Client | `wl-test` + Aufnahme; A/B 24 MiB |
| **StarryOS** | Apache-2.0 | Monolith auf ArceOS | Linux-kompatibel über ArceOS | Alpine-Rootfs | Xorg + fbdev + evdev + dwm | Subsysteme in Crates; Alpine-Rootfs |
| **SaeOS** | AGPL-3.0-only | Experimentell Rust x86_64 | Ausreichend für Sway/foot | Eigenes Image mit libc++, Sway | Sway + foot, virtio-gpu Software, Multi-VT | Minimales Software-Wayland-Rezept; AGPL-Lizenz |
| **DragonOS** | GPL-2.0 | Rust für Cloud/Sandbox | Linux-ABI; Rootfs Ubuntu 24.04 | Ubuntu 24.04; Docker/Cube Sandbox | Nur Framebuffer/fbcon | Cloud-Breite (Namespaces, cgroup2, seccomp, eBPF, nftables) |
| **KontsnorOS** | GPL-3.0 | Rust POSIX/Linux-ABI | 150+ Syscalls; Wine-Primitive | Arch/Alpine; Container | Framebuffer VRAM/fbdoom | Arch startet mit ~150 Syscalls; ohne DRM/Wayland |
| **OchraOS** | GPL-2.0-only (Kernel; gemischtes SPDX) | Framekernel x86_64 UEFI, SMP, KASLR | Ziel Linux 6.12 | Arch geplant; A/B EROFS | Eigener OchraWM geplant | Nah an Kavrion; ehrliche Roadmap; Lizenz zu prüfen |
| **FreeTNU** | BSD-2-Clause | Unix-artig Rust x86_64 | Eigene ABI | tsh, coreutils, tpkg, sysinstall | X11 funktioniert; Plasma Wayland blockiert | Kernel-Checkliste für Plasma Wayland |
| **Moss** | MIT | Asynchroner Rust-Kernel AArch64 | Linux-ABI AArch64, 109 Syscalls | Arch AArch64, Alpine | Keiner | `async fn`, `.interruptable()`, EEVDF SMP, 230+ Tests |
| **Kerla / FTL** | Unklar (prüfen) | Kerla: Rust Linux-ABI; FTL: minimaler Kernel + OS-Schicht | Linux-Kompatibilität | Initramfs/Docker; Container/Unikerne | Keiner | FTL trennt Linux-Kompatibilität in den Userspace |
| **Redox** | MIT | Mikrokernel Rust | Eigene ABI + relibc | Eigenes Userland, COSMIC, pkgutils | Orbital (nicht Wayland) | Treiber-/Userspace-Kosten im Mikrokernel |
| **vibeOS** | MIT | Monolithisch AArch64 ohne Abhängigkeiten | Eigene ABI mit Handles/Rechten | Eigenes Userland (~259k Zeilen) | Eigener Compositor mit Damage Tracking | Kernel 739 KiB; sauberes Objektmodell; Pixel-/Eingabetests |
| **Nyx** | Apache-2.0 | Rust-OS x86_64 auf echtem Laptop | Eigene ABI | Eigenes Userland | Meridian + eigene Intel-Gen9-GPU | Reale GPU-/Wi-Fi-Kosten auf physischer Hardware |
| **Lynux** | Ohne Lizenz | Rust-Kernel x86_64 | Linux-ABI; ext4, SMP | Ubuntu + Server | Keiner | Nicht kopieren; Ideen differenzieller Tests |
| **rukernel** | GPL-2.0 | Geplanter Rust-Framekernel | Generierte Linux-7.3-Spezifikation | — | Roadmap | ABI als Daten, differenzielles Orakel, Verus, TCB-Budget |
| **FluOS** | Apache-2.0 | Rust-Kernel x86_64 | Linux-ABI für statische musl-Binaries (~100 Syscalls) | zsh/oh-my-zsh/starship | Framebuffer-Konsole | Minimale ABI-Oberfläche |
| **IRON OS** | GPL-3.0 | Rust-Kernel x86_64/x86-32/AArch64 | Linux-ABI für Binärdateien | Eigenes Runtime/Shell/Browser | `iron-desktop`, nicht Wayland | Eigener Desktop gegenüber Ökosystem |
| **Rabbit** | GPL-2.0 | Rust-Kernel x86_64 | Führt Linux-Binärdateien aus | Eigene Runtime | Ohne Desktop | Sandbox-/Anwendungsansatz |
| **qunix** | Apache-2.0 | Monolith Rust M0 | Geplante Linux-ABI | Geplant | Keiner | Isolierte Linux-Treiber im Userspace mit IOMMU |
| **Trames runtime** | GPL-3.0 | Kernel-/OS-Schicht im Userspace auf anderen OS | Linux-Syscalls im Userspace | Gemeinsame Runtime | Wayland-/Vulkan-/Media-Dienste im Userspace | Alternative Architektur, kein Bare Metal |
| **Kavrion/X** | GPL-3.0-or-later/kommerziell | Rust-Framekernel; `unsafe` in `kernel-core`/arch | Linux-ABI x86_64; ohne KABI | Arch/X mit xpm/Policy/xinstall/ISO | Wayland-Smoke (DRM/KMS, evdev, llvmpipe), ohne vollständigen Desktop | Begrenzte TCB, natives Packaging; DRM weniger reif |

## 3. Lehren der führenden Projekte

### 3.1 Ferrix: Linux-Persönlichkeit und isolierte Treiber

Ferrix ist ein monolithischer Rust-Kernel mit verifiziertem Boot 0–12 auf x86_64, AArch64 und ARMv7-A und nativer Handle-ABI (`Vmo`, `Channel`, `Port`, `Job`). Die Treiber laufen in Ring 3: `devmgr` startet jeden als Prozess mit `IoMapping` pro BAR, `Interrupt` an `Port` gebunden, `Vmo` für DMA mit obligatorischer IOMMU und `Channel` zum Kernel; der Datenpfad nutzt gemeinsame Ringe, kein IPC pro Anfrage, und `Job` erlaubt den Neustart eines hängenden Treibers. `hyprix` ist ein Userspace-Wayland-Compositor mit Hyprland-artiger Konfiguration, `yserver` deckt X11 für Steam/Proton ab, und btrfs RW in Ring 3 wird mit `btrfs check` nach Hunderten von QEMU-Abbrüchen verifiziert. Lehre: Compositor im Userspace, generischer Kernel und trennbare Linux-Persönlichkeit (`linux_abi=off`).

### 3.2 Ferrite: Rezept für Arch/Wayland-Desktop

Ferrite kombiniert einen `#![no_std]`-Kernel x86_64, UEFI-Loader und vDSO (~60k Zeilen) für x86-64-v3 (x2APIC, TSC-deadline, FSGSBASE, PCID, XSAVES, P/E). Es testet Kernel, VM und SMP bis 24 CPUs mit Run Queues pro CPU, Work-Stealing, Tickless, VMAs in B-Baum, COW, Buddy/Slab, futex, POSIX-Signale, epoll/eventfd/timerfd/signalfd/memfd, AF_UNIX, ELF glibc/musl und 2048 PTYs. Sein Wayland-Rezept ist DRM/KMS/GEM, syncobj, fbcon/simpledrm und optionaler NVIDIA-Stack OpenRM/nvdriver; `ferrite-userland` paketiert mit PKGBUILDs `labwc` + wlroots. `compare.sh` führt dieselbe Binärdatei auf Linux-Host und in Ferrite innerhalb von neun Suites aus; die Hardware-Richtlinien (PCI-Blocklist, NVMe nur lesend bis zur Freigabe von Schreiben, administrative Allowlist) sind Modell für Bring-up.

### 3.3 Rux: ABI als Spezifikation und Verifikation

Rux behandelt die Linux-ABI als Spezifikation: 349 Syscalls, ext4, proc/sys, binder, io_uring; ~454k Zeilen, 557 Dateien in `kernel/src` (~413k, 97 % Rust), x86_64/riscv64/aarch64. LTP 1.139/1.869 und 2.706 Kernel-Fälle. `unsafe` sind 4.427 von 382.803 Zeilen (1,16 %) in 21 geprüften Dateien, mit Maschinen-Gate und 412 Dateien `#![forbid(unsafe_code)]`; hinzu kommen 164 Kani, 1.190 Host-Tests, 8 Loom, 4 SPIN, nächtliches Miri und 38 registrierte Divergenzen. Sein Scheduler mit globaler Queue hat fünf Klassen (Stop, Deadline EDF+CBS, RT, Fair, Idle); Pick 89–98 ns, Lock 241–273 ns, Kontext 1,23 µs. GNOME-Boot in 2.100 s mit 4 CPUs und null Paniken. Lehre: ABI-Konformität wird mit Messung, Gates und Divergenzregister verwaltet.

### 3.4 Zinnia: Hardware-Evidenz und Rust-Kritik

Zinnia demonstriert Weston Wayland und XFCE X11 in QEMU und auf einem echten ThinkPad E14 G7, mit DRM/KMS, evdev, fbcon, gemeinsamen ELF-Treibern aus initrd, ACPI über uACPI und Limine-Boot. Sein Wechsel zu C23 (2026-10-21) dokumentiert Rust-Kosten: Cargo/rustc für gemeinsame Module und eigene Targets, Abhängigkeit von nightly und `-Zbuild-std`, `alloc` ohne fallible Allokationen oder In-Place-Konstruktion, Kernel-Stacks ≥28 KiB (bis 128 KiB im Debug), Release mit 14,60 s auf Threadripper 9960X genannt, ~7.390 Dateien und 4,0 GiB Build, und `dyn Trait` mit interior mutability in VFS/DRM. Es warnt, dass weniger `unsafe` keine Sicherheit garantiert: Synchronisation, Scheduler, VM und DMA sind heikel. Lehre: Hardware-Tests sind wertvoll; die Hinweise zu Stacks und vtables gelten für jeden Rust-Kernel.

### 3.5 Asterinas: Framekernel und typisiertes Gerät

Asterinas ist die Referenz des Framekernels: OSTD begrenzt `unsafe` (~14 % des Codes im ATC'25-Artikel), und Dienste sowie Treiber werden in sicherem Rust geschrieben; 240+ Linux-Syscalls, vier Architekturen (x86_64, aarch64, riscv64, loongarch64), mehr als 250k Zeilen, OSDK und `ktest`. Hervorzuheben sind `CortenMM`, `aster-device` mit typisiertem Modell (`Driver<B>`, `ClassDevice<C>`, `Attr<D>`) und typisiertem sysfs, sowie `aster-drm` mit `/dev/dri`, GEM dumb und KMS, das Xorg mit modesetting und llvmpipe ermöglicht. Natives Wayland ist noch offen (Issue #4070, 2026-10-24) und dma-buf/PRIME in Arbeit (PR #4518, 2026-12-17). Hinzu kommen overlayfs, Mount-Propagation, neue Mount-API, virtio-fs und Self-Host. Lehre: Der Framekernel braucht solide APIs; typisierte Geräte reduzieren Fehler; dma-buf/PRIME ist die Basis für Hardware-`linux-dmabuf`.

### 3.6 Scarlet, justOS und SaeOS

Scarlet unterstützt Multi-ABI (nativ, Linux partiell, Android, xv6) über gemeinsame Objekte, mit Hypervisor SHV; `wayland-bridge` übersetzt Wayland im Userspace zu seinem SWS-Compositor und isoliert die Übersetzung in einem unprivilegierten Prozess. justOS übersetzt die Linux-ABI (statisch und dynamische glibc über `ld.so`), ergänzt Wine und Debian-Pakete über JustFS; sein eigener Desktop wird auf der CPU gezeichnet und ein Stock-Wayland-Client wird mit Linux-DRM getestet. `test-wayland.sh` (`wl-test` + Pixelaufnahme) ist eine vom Compositor unabhängige Vorlage; das A/B von 24 MiB mit SHA-256/`BOOT.CTL` und das Boot-Pack der Treiber auf einem Nur-Lese-Volume sind wiederverwendbar. SaeOS liefert das minimale Rezept: Sway + foot auf virtio-gpu Software, Multi-VT und Nix-Build; sein AGPL-3.0-only begrenzt die Wiederverwendung auf Ideen und Design.

### 3.7 Weitere Projekte und spezifische Beiträge

StarryOS nutzt Crates (`starry-process`, `starry-signal`, `starry-vm`) und führt Xorg mit fbdev/evdev auf Alpine aus. DragonOS deckt Cloud ab (Namespaces, cgroup2, seccomp, eBPF) ohne DRM/Wayland; KontsnorOS startet Arch/Alpine mit 150+ Syscalls; FluOS bedient statische musl-Binaries mit ~100 Syscalls. FreeTNU dokumentiert, warum es Plasma Wayland blockiert: DRM/KMS, Render Node, memfd, timerfd/signalfd, inotify, uevents, Seat. Moss nutzt blockierendes `async fn`, `.await`, verhindert das Halten von Spinlocks beim Suspendieren und bietet `.interruptable()`. vibeOS erreicht einen Kernel von 739 KiB und ein Image von 10,8 MiB, mit Handles/Rechten und Compositor mit Damage Tracking. Nyx dokumentiert die Kosten eigener Intel-Gen9-GPU und Wi-Fi; FTL verlagert die Linux-Kompatibilität in den Userspace. OchraOS, rukernel und qunix erkunden Framekernel, ABI als Daten mit Verus und Userspace-Treiber mit IOMMU; Lynux hat keine Lizenz und Trames arbeitet im Userspace.

## 4. Gesammelte Checkliste für Wayland (Schichten 0–3)

### 4.1 Schicht 0: ABI und Verkabelung

ELF64, `ld.so`, PIE/static-PIE und `auxv`; `memfd_create` mit Sealing, `/dev/shm`, beschreibbares gemeinsames `mmap`, `msync` und `mremap`; `epoll`/`poll` mit `eventfd`, `timerfd` und `signalfd`; `futex`, Threads, Signale und TLS; AF_UNIX mit `SCM_RIGHTS`, Credentials, abstrakten Sockets; echtes `inotify`, `openat2`/`statx`, `/proc`, `/sys`, `prctl`, Capabilities und `seccomp`.

### 4.2 Schicht 1: DRM/KMS und Buffer

`/dev/dri/card0`, `VERSION`/`GET_CAP`/`SET_CLIENT_CAP`/Master; `GETRESOURCES`, CRTC/Encoder/Connector, Properties und Blobs; `ADDFB2`/`RMFB`, Dumb Buffer, mmap und GEM-Handles; `SETCRTC`, `PAGE_FLIP`, Events, atomarer Commit; Master/VT (`VT_SETMODE`, `KDSKBMODE`, `VT_ACTIVATE`, `VT_EVENT`). Render Node, GBM/EGL, dma-buf/PRIME und syncobj nur für Beschleunigung/`linux-dmabuf`; llvmpipe + `wl_shm` genügen für den Anfang.

### 4.3 Schicht 2: Eingabe, Seat und Dienste

evdev und libinput-Ioctls; sysfs/uevent/udev, `/sys/class/input`, `/sys/class/drm`, `/sys/class/tty`; logind/seatd, Berechtigungen/ACL, `XDG_RUNTIME_DIR`; systemd --user, D-Bus, journald, Portale, PipeWire und optional XWayland.

### 4.4 Schicht 3: Sitzung und Teststrategie

1. Host-Tests für Structs, ioctl und ABI.
2. Generischer Wayland-Smoke (logind/seat/weston-headless/`wl_shm`).
3. Stock-Wayland-Client mit `wl_shm`, `xdg-shell` und Pixelaufnahme, ohne Bindung an einen Compositor.
4. Optionale Compositor-Matrix (Sway, Weston, labwc, KDE, GNOME), per Pakete installiert.
5. Hardware-/Modeset-Matrix und langer Soak.

## 5. Offene Lücken und Chancen

- **Natives Wayland in einem Framekernel mit kleiner TCB.** Asterinas hat es noch nicht; Kavrion/X hat nur einen generischen Wayland-Smoke und weniger reifes DRM als Asterinas.
- **Installierbare Sitzungen mit Arch-Paketen, signiertem Repository und Installer auf einem sauberen Kernel.** Ferrite kommt mit PKGBUILDs näher; Kavrion/X liefert xpm, Richtlinie, xinstall und Online-ISO.
- **Reproduzierbare Validierung einer generischen Sitzung mit Stock-Clients**, ohne Bindung an einen Compositor.
- **Automatische `ENOSYS`-Abrechnung** und Triage von Logs von systemd, udev und NetworkManager.
- **ABI- und Dateisystemkonformität mit LTP/xfstests** in einem reproduzierbaren Rahmen.
- **Gemeinsame physische Hardware.** Fast alle sind in QEMU oder auf ein oder zwei Maschinen; Nyx, Ferrix und Zinnia sind Ausnahmen. dma-buf/PRIME und beschleunigte GPU bleiben die harte Anforderung.

## 6. Querschnittslehren und Lizenzen

1. **Eine breite ABI liefert keinen Desktop.** DragonOS, KontsnorOS, FreeTNU und FluOS führen Linux-Software ohne DRM und Wayland aus; wer einen Desktop ausführt, beherrscht DRM/KMS, Eingabe, shm, AF_UNIX und Seat.
2. **Eine kleine TCB wird mit überprüfbaren Mechanismen nachgewiesen.** Allowlists, Maschinen-Gates, Messung von `unsafe` und formale Verifikation trennen Rux, Asterinas und Ferrix.
3. **Der differenzielle Vergleich mit Linux ist das nützlichste Orakel.** Dieselbe Binärdatei oder Operation auf Host und Gast auszuführen erkennt Semantikfehler, die Unit-Tests nicht sehen.
4. **Jede Aussage braucht einen Test, der fehlschlagen kann**, und eine Negativkontrolle, die bestätigt, dass er beim Brechen der Prüfung fehlschlägt.
5. **Lizenzen bestimmen die Wiederverwendung.** MIT, BSD und Apache-2.0 erlauben Wiederverwendung mit Attribution und Hinweisen (Apache enthält eine Patentgewährung); MPL-2.0 ist Copyleft pro Datei; GPL-2.0-only ist inkompatibel mit GPL-3.0-only; AGPL-3.0-only ist starkes Copyleft auch im Netz; ohne Lizenz wird nichts wiederverwendet. Keine Rechtsberatung.
6. **Glaubwürdige Projekte veröffentlichen Grenzen.** Reife Projekte erklären „nicht fertig“; READMEs mit Schlagzeilen ohne Tests, Releases oder Logs sind keine Evidenz.

## 7. Quellen und Verifikation

Öffentliche Quellen, konsultiert am 2026-12-18 (Lizenzen und Status erneut prüfen):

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

Zitierte Dokumentation: `docs/desktop-kde-wayland.md` (FreeTNU), `docs/graphics/wayland-bridge.md` (Scarlet), `scripts/test-wayland.sh` und `scripts/linux/wl-test.c` (justOS), `docs/sway.md` (SaeOS), `docs/x11.md` (StarryOS); ATC'25, Issues #2938, #3126, #4070 und PR #4518 (Asterinas); Blog «Rewriting» von Zinnia (2026-10-21). Kavrion/X nutzt interne Dokumentation ohne öffentliche URL. CottonOS (https://github.com/aryansrao/CottonOS) ist wegen geringer Überschneidung und unklarer Lizenz ausgeschlossen.

## Schlussfolgerungen

Die Evidenz zeigt drei Ergebnisse. Erstens implementieren mehrere Rust-Kernel eine nutzbare Linux-ABI mit unterschiedlichen TCBs: Monolith mit differenzieller Verifikation (Ferrite), Spezifikation mit LTP (Rux), Linux-Persönlichkeit über Objekte (Ferrix) und Framekernel (Asterinas). Zweitens ist Wayland oder X11 mit echten Clients machbar mit DRM/KMS, Eingabe, shm, AF_UNIX und Seat, mit Demonstrationen auf Hardware (Zinnia), NVIDIA (Ferrite), eigenem Compositor (Ferrix) und minimalen Rezepten (SaeOS). Drittens vereint kein Projekt kleine TCB, beschleunigtes Wayland, Standardpakete und breite reproduzierbare Validierung.

Es fehlen dma-buf/PRIME und echte GPU, Validierung von Sitzungen mit Stock-Clients, ABI-/Dateisystemkonformität in lokalen Rahmen, Triage von `ENOSYS` und physische Hardware. Zukünftige Arbeiten müssen sie mit Tests messen, die fehlschlagen können, Vergleich mit Linux, veröffentlichten Grenzen und kompatiblen Lizenzen.

---

*Serie «Die Grenze des Kerns»: [Index](../introduccion-y-metodo/) · vorheriger: [Größen, Leistung und Validierung — Die Grenze des Kerns — X](../tamanos-rendimiento-y-validacion/) · nächster: [Muster, Risiken und offene Agenda — Die Grenze des Kerns — XII](../patrones-riesgos-y-agenda/).*
