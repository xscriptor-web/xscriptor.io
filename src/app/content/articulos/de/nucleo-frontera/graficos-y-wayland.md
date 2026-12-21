---
title: "Grafik und Wayland-Sitzung — Die Grenze des Kerns — VIII"
description: "Studie über die Grafik-Pipeline und Wayland: DRM/KMS, GEM, dma-buf, evdev, Mesa llvmpipe, Sitzung, Desktop-Anforderungen, Tests, Vergleich und Fall Kavrion."
keywords: ["DRM/KMS", "GEM", "dma-buf", "Wayland", "evdev", "Mesa llvmpipe", "wl_shm", "logind", "libinput", "Framebuffer", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 8
categories: ["Technologie", "Forschung", "Betriebssysteme", "Grafik"]
image: "/images/blog/nucleo-frontera-8.webp"
---

# Grafik und Wayland-Sitzung — Die Grenze des Kerns — VIII

## Zusammenfassung

Dieser Teil untersucht die Grafik-Pipeline und die Wayland-Sitzung als Grenze zwischen generischen Kernel-Schnittstellen und Compositor-Richtlinie. Er prüft Schichten, DRM/KMS, GEM, dma-buf/PRIME, Render Nodes, Konsole, evdev, Mesa llvmpipe, Sitzung mit `wl_shm`/logind/D-Bus und Anforderungen pro Schicht für Nicht-Linux-Kernel. Er vergleicht Ferrite, Rux, Zinnia, Ferrix, SaeOS, Asterinas, justOS, Scarlet und FreeTNU (Snapshot 2026-12-18) und grenzt Kavrion auf den Stand 2026-12-20 ab.

## 1. Trennung Kernel/Userspace und Richtlinie generischer Schnittstellen

Der Kernel implementiert Wayland nicht: Er stellt generische Mechanismen bereit (DRM/KMS, evdev, memfd, epoll, futex, AF_UNIX) und überlässt D-Bus, logind und Seat dem Userspace. Die Richtlinie vermeidet compositorspezifischen Code: Jede standardmäßige Wayland-Sitzung (Hyprland, Sway, labwc, Weston, KDE Plasma, GNOME) muss mit Paketen installierbar sein und als normale Sitzung starten; Hyprland, Quickshell oder equisdots sind optionale Tests, keine Abhängigkeiten des Kernels oder des Basis-Images. Ein Fehler wird in der generischen Schnittstelle behoben, nicht mit Compositor-Patches. Das Basis-Image enthält standardmäßig keinen Desktop; natives NVIDIA/Linux-KABI bleibt außerhalb des MVP (`nvidia.ko`, LinuxKPI, DKMS), mit GOP oder Passthrough als Wege.

Der Vergleich bestätigt die Grenze: Ferrix hält `hyprix` und `yserver` im Userspace; Scarlet übersetzt Wayland mit unprivilegiertem `wayland-bridge` nach SWS; SaeOS nutzt Sway; Zinnia Weston und XFCE; justOS behält einen eigenen Desktop und einen Stock-Client. Redox/Orbital ändert das Protokoll, nicht die Trennung von Mechanismus und Richtlinie.

## 2. Architektur der Grafik-Pipeline

```text
Anwendungen / Compositor / Toolkits (GTK, Qt, Chromium)
  -> libwayland / EGL / GLES / Vulkan / libxkbcommon / Schriftarten
    -> Mesa (llvmpipe oder GPU-Treiber) + libdrm + GBM + libinput + libseat
      -> Wayland-Socket, D-Bus, udev, logind/seat, DRM/KMS, evdev, memfd
        -> Kernel: DRM-Core, virtio-gpu 2D, Eingabe, VFS/sysfs, IPC
          -> Hardware: virtio-gpu, GOP/Framebuffer, echte GPU (außerhalb des MVP)
```

Der Wayland-Socket ist `AF_UNIX` mit Nachrichten und Buffer-Deskriptoren; D-Bus koordiniert Sitzung und Dienste; libdrm sendet ioctls an `/dev/dri`; GBM allokiert Buffer; Mesa wählt llvmpipe oder GPU-Treiber; libinput liest evdev und zählt über udev/`sysfs` auf; libseat spricht mit logind/seatd für Berechtigungen und VT; memfd und shm transportieren Pixel. Der Kernel steuert Modeset, Speicher, Synchronisierung, Eingabe und Ereignisse. Der minimale Software-Weg sind DRM-Dumb-Buffer oder Framebuffer + evdev + memfd/shm + epoll/timerfd + logind/seat oder direktes VT + D-Bus; die Beschleunigung ergänzt Render Node, GBM/EGL, dma-buf/PRIME, syncobj und GPU-Treiber.

ABI-Breite ersetzt nicht die Pipeline: DragonOS und KontsnorOS verwenden Framebuffer ohne DRM/Wayland; FreeTNU bringt X11 mit Framebuffer zum Laufen und blockiert Plasma Wayland wegen DRM/KMS, Render Node, memfd, timerfd/signalfd, inotify, uevents und Seat; StarryOS nutzt Xorg fbdev + evdev + dwm; Asterinas hält Xorg Modesetting + llvmpipe mit offenem Wayland.

## 3. DRM/KMS, GEM und Grafikspeicher

DRM/KMS verwaltet `/dev/dri/card0`, Master/Drop-Master, Ressourcen (CRTC, Encoder, Connector, Eigenschaften und Blobs), Modi und Präsentation. Legacy-Modeset (`SETCRTC`, `PAGE_FLIP`) deckt einfache Tests ab; KWin und wlroots erfordern atomare Commits. `ADDFB2`/`RMFB` und die Dumb Buffer (`CREATE_DUMB`, `MAP_DUMB`, `DESTROY_DUMB`) liefern CPU-mappbaren Speicher für Software-Rendering. GEM verwaltet Handles, `mmap` und Schließen; PRIME/dma-buf teilt Buffer zwischen Prozessen und Geräten und trägt `linux-dmabuf`; syncobj ergänzt explizite Synchronisierung; die Render Nodes (`renderD128`) erlauben Rendern ohne Master. Page-Flip-/Vblank-Ereignisse müssen über `poll`/eventfd ankommen, und VT erlaubt den Sitzungswechsel. Der Software-Weg nutzt Dumb Buffer, GEM und shm; Render Node, GBM/EGL, dma-buf/PRIME und syncobj gehören zum beschleunigten Weg.

Ferrite ist das vollständigste Rezept: DRM/KMS/GEM, syncobj, fbcon/simpledrm und optionale NVIDIA-OpenRM/nvdriver-Pipeline, getrennt durch Features. Zinnia integriert DRM, evdev und fbcon und führt Weston/XFCE in QEMU und auf einem ThinkPad E14 G7 aus. Asterinas pflegt `aster-drm` (DRM-Core, `/dev/dri`, GEM Dumb, KMS); Xorg Modesetting und llvmpipe funktionieren, Wayland steht noch im Issue #4070 (2026-10-24) und dma-buf/PRIME im PR #4518 (2026-12-17). justOS übersetzt DRM und testet einen Stock-Client; SaeOS bewegt Sway/foot über Software-virtio-gpu; FreeTNU fehlt DRM/KMS und Render Node.

## 4. Konsole, Eingabe, Seat und Enumerierung

Die serielle Textkonsole und der UEFI-GOP-Framebuffer dienen als `fbcon` für frühe Meldungen und Notfälle und helfen in Systemen ohne Compositor oder bei visueller Fehlersuche; Zinnia ergänzt Schriftart und ANSI-Parser, Ferrite nutzt fbcon/simpledrm. In einer grafischen Sitzung ersetzen sie DRM/KMS nicht.

Die Eingabe ist evdev in `/dev/input/event*`: Warteschlangen pro Deskriptor, Timestamps und `EV_SYN`. `EVIOCG*` meldet ID, Name, Tasten-, relative und absolute Bits; LED und Force Feedback sind optional. `poll`/`epoll` wecken libinput/libseat für Tastatur, Maus und Tablet; `libxkbcommon` ist Userspace und benötigt mmap, Keymaps und Schriftarten. PS/2 und xHCI HID sind reale Wege und erfordern die Abdeckung der libinput-Ioctls.

Die Enumerierung nutzt `/sys/class/input`, `/sys/class/drm`, `/sys/class/tty`, `uevent` und devtmpfs; udev berechnet `ID_INPUT` und `ID_PATH`. logind oder seatd liefern `VT_SETMODE`, `KDSKBMODE`, `VT_ACTIVATE`, `VT_EVENT`, `uaccess`-ACLs für `/dev/dri/*` und `/dev/input/*` sowie Sockets in `$XDG_RUNTIME_DIR` mit korrekten Berechtigungen.

## 5. Mesa llvmpipe und Software-Rendering

llvmpipe ist der LLVM-basierte Software-Rasterizer von Mesa: Er liefert OpenGL/EGL ohne GPU und ermöglicht die Validierung eines Desktops in QEMU mit virtio-gpu 2D. Er benötigt weder Render Node noch GPU, verlangt aber `mremap` (Mesa/LLVM), beschreibbaren Shared Memory (`MAP_SHARED|PROT_WRITE` in tmpfs), `memfd_create`+Sealing, epoll/eventfd/timerfd, futex, Threads, `mmap` großer Dateien, TLS und Signale. Die Closure von llvmpipe kann Hunderte MiB an `PT_LOAD` belegen (`libLLVM`, `libgallium`, `libicudata`), weshalb User-Fenster und Heap dimensioniert werden müssen.

Der Software-Weg reicht zum Starten von Sitzungen: Zinnia führt Weston/XFCE ohne Beschleunigung aus; Ferrite beginnt mit llvmpipe + `wl_shm`; SaeOS nutzt Sway/foot in Software; Asterinas validiert Xorg mit llvmpipe; justOS prüft Pixel mit einem Stock-Client. Er validiert keine GPU-Treiber, kein dma-buf/PRIME, kein syncobj, kein `linux-dmabuf` und keine Leistung.

## 6. Wayland-Sitzung und Desktop-Dienste

Eine Wayland-Sitzung kombiniert Socket in `$XDG_RUNTIME_DIR`, `wl_shm`-Buffer in memfd/shm mit Sealing, epoll, `xdg-shell`/`xdg-decoration` und Compositor. Es arbeiten systemd --user, User-/System-D-Bus (dbus-broker), logind mit Seat, User-Manager, User-Bus, journald, udev, Portale (`xdg-desktop-portal`, `-gtk`, `-hyprland`), PipeWire/WirePlumber und XWayland. Ihre Ausfälle offenbaren häufig ABI-Bugs bei Credentials, inotify, cgroups, ACLs oder Timern.

weston-headless, `wayland-info` und ein `wl_shm`-Client testen die Verkabelung, keinen Produkt-Desktop. Rux führt GNOME Shell Wayland (Ubuntu 22.04/24.04, systemd 255) auf x86_64 und riscv64 aus; Ferrite paketiert labwc/wlroots, foot, fuzzel, thunar und Chromium mit PKGBUILDs; Zinnia nutzt Weston/XFCE; Ferrix bietet `hyprix` und `yserver`; SaeOS nutzt Sway mit Multi-VT; justOS paketiert Debian auf JustFS; Scarlet isoliert die Übersetzung in `wayland-bridge`; FreeTNU hat funktionierendes X11 und blockiertes Plasma Wayland.

## 7. Anforderungen für Wayland/X11 in einem Nicht-Linux-Kernel (Schichten 0–3)

| Schicht | Anforderungen | Rolle |
|---|---|---|
| Schicht 0 — ABI-Verkabelung | ELF64, `ld.so`, `PT_INTERP`, static-PIE, auxv; `memfd_create`+Sealing, `/dev/shm`; gemeinsames `mmap`, `msync`, `mprotect`, `mremap`; epoll/poll, eventfd/timerfd/signalfd; futex, Threads, TLS, Signale, siginfo/altstack; AF_UNIX mit `SCM_RIGHTS`, `SO_PEERCRED`, abstrakten Sockets; inotify; `openat2`/`statx`; `prctl`, Capabilities, seccomp; Berechtigungen in `$XDG_RUNTIME_DIR` | Basis für glibc, libwayland, Mesa, Qt und GLib |
| Schicht 1 — DRM/KMS | `card0` mit `VERSION`, Caps, Master; CRTC/Encoder/Connector/Props/Blob; `ADDFB2`/`RMFB`, Dumb Buffer, GEM, mmap; Legacy + `ATOMIC`; Master/VT (`VT_SETMODE`, `KDSKBMODE`, `VT_ACTIVATE`, `VT_EVENT`); Render Node, GBM/EGL, dma-buf/PRIME, syncobj; Page Flip/Vblank per `poll`/eventfd | Software-Rendering und Präsentation; Beschleunigung mit GPU |
| Schicht 2 — Eingabe, Seat und udev | evdev und libinput-Ioctls; `/sys/class/input`, `drm`, `tty`; `uevent`; `ID_INPUT`, `ID_PATH`; logind/seatd, `/dev/tty*`, `VT_*`, `uaccess`-ACL; `libxkbcommon` im Userspace | Eingabe, Sitzungswechsel und Berechtigungen |
| Schicht 3 — Sitzung und Dienste | systemd --user, User-/System-D-Bus, `XDG_RUNTIME_DIR`, `XDG_SESSION_TYPE=wayland`, `/run/user/1000`, PAM/logind, journald, Portale, PipeWire/WirePlumber, XWayland | Verkabelung in Desktop verwandeln |

Die Checkliste fasst FreeTNU, Zinnia, Ferrite, Rux, Ferrix, Scarlet, justOS, SaeOS, Asterinas und Kavrion zusammen. Sie ist kumulativ: Ohne Schicht 0 starten die Clients nicht; ohne DRM/KMS gibt es keine Präsentation; ohne Eingabe/Seat keine Interaktion; ohne Dienste keine Portale, kein Audio und kein X11. Das Software-Minimum nutzt Dumb Buffer, evdev, memfd/shm, epoll/timerfd, logind/seat oder direktes VT und D-Bus.

## 8. Teststrategie und Fehlerbilder

Die Validierung erfolgt in sechs Schritten: Host-Tests für DRM-Structs, Ioctls, VFS und Sockets; Kernel-Smokes (`drm`, `gpu`, `input`, `fbcon`, `compositor`, `mesa`, `wayland`); Stock-Wayland-Client gegen libwayland-client, libxkbcommon, `xdg-shell` und `xdg-decoration`, der eine `wl_shm`-Oberfläche erstellt, Eingabe injiziert und Pixel prüft, ohne von einem Compositor abzuhängen; optionale Compositor-Matrix (Sway/wlroots, Weston, labwc, KDE Plasma, GNOME), in der jeder Fehler in der generischen ABI behoben wird; Hardware/Modeset (virtio-gpu, bochs/simpledrm, physisches GOP, VT, XWayland); und stundenlanger Soak mit 4 CPUs ohne Paniken oder Lecks. Jeder Test erfasst Profil, Beschleunigung, CPUs, RAM und Log, mit differenzieller ABI gegen Linux und Negativkontrollen.

| Symptom | Wahrscheinliche Ursache |
|---|---|
| `DRM_IOCTL_MODE_*` liefert `ENOTTY`/`EINVAL` | DRM-Ioctl oder -Eigenschaft fehlt oder ist falsch |
| Compositor beendet sich wegen fehlendem GBM/EGL/Render Node | Hardware-GL nicht verfügbar; llvmpipe/`wl_shm` verwenden |
| libinput sieht keine Geräte | evdev-Ioctls, `sysfs`, `uevent` oder Berechtigungen fehlen |
| logind lehnt Sitzung oder Seat ab | D-Bus-Credentials, `/proc`, VT-Ioctls, cgroup oder ACL |
| inotify verliert Änderungen | Schlüssel `(fs_id, ino)`, `CLOSE_WRITE` oder `MOVED_*` unvollständig |
| timerfd/eventfd verlieren Wakeups | Timer-Übergabe oder epoll-Edge falsch |
| D-Bus/GLib stürzt ab | AF_UNIX-/`SCM_RIGHTS`-Credentials oder Poll-Completion im falschen Slot |
| Schwarzer Bildschirm nach Modeset | `PAGE_FLIP`/Ereignis, Master/VT oder Präsentationsweg fehlt |

## 9. Produktionslücken und Kernel-Vergleich

Die gemeinsamen Lücken sind: vollständiges Atomic mit Page Flip/Vblank; Render Node, GBM, dma-buf/PRIME, syncobj und `linux-dmabuf`; Intel/AMD/NVIDIA-GPU-Treiber außerhalb des MVP (GOP, simpledrm oder Passthrough); Geräte-ACLs/xattrs für logind/seat/Portale, mit Grenzen bei polkit/journal; PipeWire-Audio und Bluetooth als ABI-Nutzer; reproduzierbare Compositor-Matrix mit Screenshots und Soak.

| Projekt | Evidenz und Ansatz | Lehre |
|---|---|---|
| Ferrite | labwc/wlroots, foot, fuzzel, Chromium; DRM/KMS/GEM, syncobj; NVIDIA OpenRM optional | Rezept Software→Hardware und Arch-Paketierung |
| Rux | GNOME Shell Wayland auf Ubuntu 22.04/24.04 (x86_64, riscv64); GNOME-Boot mit 4 CPUs | Vollständige Sitzung als Qualitätshürde |
| Zinnia | Weston und XFCE in QEMU und auf ThinkPad E14 G7; DRM, evdev, fbcon | Wayland/X11 ohne Beschleunigung auf realer Hardware |
| Ferrix | `hyprix` (Hyprland-ähnliche Konfiguration), `yserver` X11, Ring-3-Treiber | Compositor im Userspace und generische Grenze |
| SaeOS | Sway + foot in Software auf virtio-gpu, Multi-VT | Minimales Rezept; AGPL-3.0-only |
| Asterinas | `aster-drm`, Xorg Modesetting + llvmpipe; Wayland offen (#4070), dma-buf PR #4518 | DRM im Framekernel; dma-buf/PRIME für Hardware |
| justOS | `wl-test` mit Stock-Client und Pixelprüfung | Vom Compositor unabhängiger Test |
| FreeTNU | funktionierendes X11; Plasma Wayland durch Lückenliste blockiert | Praktische Checkliste der Anforderungen |
| Scarlet | `wayland-bridge` im Userspace übersetzt nach SWS | Protokollübersetzung isolieren |

## 10. Fallstudie: Kavrion und X

Kavrion wendet die Richtlinie aus Abschnitt 1 an: generische Linux-Schnittstellen, kein Compositor-Code, mit xpm installierbare Standard-Sitzungen, Hyprland/Quickshell/equisdots als optionale Tests, kein Standard-Desktop und natives NVIDIA außerhalb des MVP (GOP oder Passthrough). Die Konsole kombiniert seriellen Text und UEFI-GOP-Framebuffer als `fbcon` für frühe Meldungen und Notfälle.

Bei DRM/KMS wird `/dev/dri/card0` über virtio-gpu exponiert; der DRM-Core liegt in `repos/kernel/src/drm/` und `repos/kernel-gfx/src/drm/`. Implementiert oder validiert: `VERSION`, `GET_CAP`, `SET_CLIENT_CAP`, `SET_MASTER`/`DROP_MASTER`, Enumerierung `GETRESOURCES`/`GETCRTC`/`GETENCODER`/`GETCONNECTOR`, Eigenschaften (`GETPROPERTY`, `GETPROPBLOB`, atomare), `ADDFB2`/`RMFB`, `CREATE_DUMB`/`MAP_DUMB`/`DESTROY_DUMB`, GEM-Handles und `mmap`-Offsets. Legacy-`SETCRTC`/`PAGE_FLIP` und ein Teil von `ATOMIC` funktionieren; vollständige atomare Abdeckung und Master/VT (`AUTH_MAGIC`, Gamma, logind/seat, VT-Wechsel) sind weiter in Entwicklung. Render Node `/dev/dri/renderD128`, dma-buf/PRIME und syncobj bleiben außerhalb des Software-Wegs und sind für Beschleunigung und `linux-dmabuf` nötig. virtio-gpu deckt 2D-Kommandos ab (`GET_DISPLAY_INFO`, `RESOURCE_CREATE_2D`, `TRANSFER_TO_HOST_2D`, `RESOURCE_FLUSH`, `SET_SCANOUT`); virgl/venus 3D bleiben außen vor.

Die Eingabe nutzt virtio-input und evdev (`/dev/input/event*`) mit Warteschlangen pro Deskriptor, Timestamps und `EV_SYN`; `EVIOCG*` deckt ID, Namen, Tasten-/relative/absolute Bits und optional LED/FF ab, integriert mit `poll`/`epoll`, libinput/libseat sowie Tastatur, Maus und Tablet. PS/2 und xHCI HID sind reale Wege und erfordern die Prüfung der libinput-Ioctls.

Mesa llvmpipe ist mit `mesa-smoke` validiert (LLVM, korrektes Testpixel). Es verlangt `mremap`, beschreibbaren Shared Memory (`MAP_SHARED|PROT_WRITE` in tmpfs), `memfd_create`+Sealing, epoll/eventfd/timerfd, futex, Threads, `mmap` großer Dateien, TLS und Signale; es benötigt weder Render Node noch GPU. Seine Closure kann Hunderte MiB an `PT_LOAD` belegen (`libLLVM`, `libgallium`, `libicudata`); historisch wurden die User-Region auf 1 GiB und der UEFI-Heap auf 512 MiB vergrößert. `wayland-smoke` mit `WAYLAND_SMOKE_SHIM=0` validiert systemd --user, User-/System-D-Bus (dbus-broker), logind/seat, User-Manager/User-Bus, weston-headless, `wayland-info`, `wl_shm` und Testclient; es zeigt Infrastruktur, keinen Produkt-Desktop. Als optionaler realer Fall wurden Hyprland + Quickshell + XWayland mit Autostart, Layern, Tastatur/Maus/Tablet, Cursor und Screenshot getestet, wobei `swayosd-libinput-backend` maskiert wurde, wenn es angebracht war.

Lücken: vollständiges Atomic mit Page Flip/Vblank; Render Node, GBM, dma-buf/PRIME, syncobj und `linux-dmabuf`; echte GPU-Treiber außerhalb des MVP; Geräte-ACLs/xattrs für logind/seat und Portale; Audio/Bluetooth; reproduzierbare Compositor-Matrix mit Screenshot; Genauigkeit von `EPOLLET`, `rseq`-/Robust-List-Schuld, Prüfung von `CLOSE_WRITE`/`ftruncate`, Sealing und umask/Vererbung.

## Schlussfolgerungen

Die Grafik-Pipeline trennt Mechanismus und Richtlinie: Der Kernel liefert DRM/KMS, Buffer, Synchronisierung, evdev und IPC; Compositor, Mesa und Dienste leben im Userspace. DRM/KMS mit Dumb Buffern, evdev, memfd/shm und Seat genügen, um einen Software-Desktop mit llvmpipe und `wl_shm` zu validieren (Zinnia, Ferrite, SaeOS, justOS, Asterinas). Die Beschleunigung erfordert Render Node, GBM/EGL, dma-buf/PRIME, syncobj und GPU-Treiber, ein Sprung, den Ferrite und Ferrix veranschaulichen. Kavrion deckt generische Sitzung, llvmpipe und einen Teil von DRM/KMS ab; seine atomaren, Synchronisierungs- und GPU-Lücken markieren die Distanz zur Produktion.

---

*Serie «Die Grenze des Kerns»: [Index](../introduccion-y-metodo/) · vorheriger: [Netzwerk, Treiber und Hardware — Die Grenze des Kerns — VII](../red-drivers-y-hardware/) · nächster: [Boot, Paketierung und Lebenszyklus — Die Grenze des Kerns — IX](../arranque-empaquetado-e-instalacion/).*
