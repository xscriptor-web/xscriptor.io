---
title: "ABI, Syscalls und Kompatibilität — Die Grenze des Kerns — III"
description: "Analyse der Userspace-ABI gegenüber der KABI, des Linux-x86_64-Vertrags — Syscalls, Strukturen, errno, ioctls, vDSO und ELF —, der Stufen L0–L6, der ENOSYS-Politik und der differenziellen Verifikation."
keywords: ["Userspace-ABI", "KABI", "Linux-x86_64-Syscalls", "Linux-Kompatibilität", "Stufen L0–L6", "ENOSYS", "vDSO", "ELF", "LTP", "differenzielle Tests", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 3
categories: ["Technologie", "Forschung", "Betriebssysteme", "ABI & Kompatibilität"]
image: "/images/blog/nucleo-frontera-3.webp"
---

# ABI, Syscalls und Kompatibilität — Die Grenze des Kerns — III

## Zusammenfassung

Dieser Teil trennt die Userspace-ABI von der internen KABI und zerlegt den Linux-x86_64-Vertrag in seine beobachtbaren Elemente: Syscall-Nummerierung, Aufrufkonvention, `#[repr(C)]`-Strukturen, `errno`, Flags, `ioctl`, Signale, `futex`, Pseudo-Dateisysteme, netlink und ELF. Es werden die Reifestufen L0–L6, die Politik ehrlicher Fehler und die Erfassung von Abweichungen, die sichtbare Identität gegenüber der Kompatibilitätsidentität, die Aufrufoberfläche nach Bereichen und die Verifikationsmethoden behandelt; die Strategien von Rux, Ferrite, Zinnia, justOS, Scarlet, Asterinas und Ferrix werden verglichen und der Fall Kavrion abgegrenzt. Externe Daten: Snapshot 2026-12-18; Kavrion: Stand 2026-12-20.

## 1. Userspace-ABI und KABI: zwei verschiedene Verträge

Ein Kernel kann Linux-Binärdateien ausführen, ohne Code mit Linux zu teilen. Was der Userspace beobachtet — Aufrufnummern, Registerkonvention, Strukturlayouts, Fehlercodes, Flag-Semantik und Nebeneffekte — bildet die Userspace-ABI. Die KABI ist der interne Vertrag von Linux: Organisation seiner Strukturen, exportierte Symbole und Format der `.ko`-Module. Erstere ist stabil und beobachtbar; Letztere ändert sich zwischen Versionen und zwingt dazu, ein fremdes Kernelmodell mit seinem Speicher-, Sperr- und Gerätemodell zu emulieren.

| Strategie | Was sie tut | Beispiele | Hauptrisiko |
|---|---|---|---|
| Direkte Reimplementierung von Syscalls | Implementiert die native Linux-Schnittstelle auf eigenen Objekten | Ferrite, Rux, Asterinas, Kavrion | Breite Oberfläche und Semantik mit Feinheiten |
| Übersetzung in native Objekte | Jeder Linux-Aufruf wird in eigene Primitive übersetzt | justOS, Scarlet | Doppeltes mentales Modell; Flags und Fehler |
| Persönlichkeitsschicht | Vom Kernel getrenntes ABI-Modul | Scarlet (`abi-*`) | Mehr Tests und Grenzen zwischen Schichten |
| ABI als generierte Spezifikation | Aus Linux-Quellen abgeleitete Tabellen und differenzielles Orakel | rukernel (Design) | Abhängigkeit von der Quelle und unvollständige Abdeckung |
| Eigene Libc und Portierungen | Baut ein eigenes Userland | Ferrix (`ferrousli`), Redox (`relibc`) | Führt das bestehende Binär-Ökosystem nicht ohne Zusatzarbeit aus |

Die Kompatibilität wird durch die Ausführung realer Programme wie glibc, bash, coreutils, systemd, NetworkManager, xpm, Mesa und Compositor gemessen; der Desktop übt Kombinationen von Flags, Fehlern und Zuständen aus, die nur unter realer Last auftreten.

## 2. Elemente des Linux-x86_64-Vertrags

Der Vertrag zerfällt in prüfbare Teile:

- **Nummerierung und Dispatch.** Jeder Syscall hat eine feste Nummer pro Architektur; in x86_64 stützen sich die Tabellen von Rux auf `asm-generic`. Die Tabelle muss mit der des Systems übereinstimmen, das die Binärdatei kompiliert hat, ohne Nummern für unterschiedliche Semantiken wiederzuverwenden.
- **Aufrufkonvention.** Die Nummer wandert in `rax`; die Argumente in `rdi`, `rsi`, `rdx`, `r10`, `r8` und `r9`; der Rückgabewert in `rax`. Aufrufe werden mit `syscall` ausgelöst und kehren über `sysret` zurück. Ein Fehler wird als negativer Wert im Bereich `-4095..-1` kommuniziert, nicht als separates Flag.
- **Strukturen.** Gemeinsam genutzte Strukturen verwenden `#[repr(C)]` und werden mit `size_of`/`offset_of` gegen die Definition von Linux x86_64 abgeglichen. Typisierte UAPI und eine einzige Umwandlung von internem `errno` in einen negativen Rückgabewert (Muster von Ferrite und Rux) vermeiden stille Abweichungen mit glibc und systemd.
- **Fehler und Flags.** `EINTR`, `EAGAIN`, `EEXIST`, `ENOTTY` oder `EINVAL` sind Teil des beobachtbaren Vertrags. Flags wie `O_CLOEXEC`, `O_NONBLOCK`, `SA_RESTART`, `CLONE_*`, `SO_*`, `RESOLVE_*`, `EPOLLET` und `EPOLLONESHOT` ändern das Verhalten und dürfen nicht ignoriert werden.
- **`ioctl`.** Jede Anfrage ist eine kodierte Nummer; ein unbekannter Code muss `ENOTTY` zurückgeben und keinen Erfolg oder allgemeinen Fehler. Ein konkreter Fall ist `SIOCOUTQ`, dessen `ENOTTY` dbus-broker als fatal interpretiert.
- **Signale und `futex`.** Zustellung, Sperren, Suspendierung, `siginfo`, alternativer Stack und Rückkehr aus dem Handler sind Vertrag; `futex` ist die Grundlage von pthreads und der Compositor.
- **Pseudo-Dateisysteme und netlink.** `/proc` und `/sys` sind Text mit Format, das von systemd, udev und NetworkManager konsumiert wird; netlink verlangt ACK, `nlmsg_pid` und Padding-Toleranz. Der ELF-Loader vervollständigt das Bild.

## 3. Kompatibilitätsstufen L0–L6

Zur Ordnung des Fortschritts wird eine Reifeskala verwendet, die auf der Software basiert, die der Kernel ausführen kann. Jede Stufe fügt Schnittstelle und Semantik hinzu; die Sprünge sind nicht austauschbar.

| Stufe | Ziel | Was sie belegt |
|---|---|---|
| L0 | statisches `busybox` | Basis-Syscalls, ELF-Loader, initramfs |
| L1 | `bash` und coreutils mit glibc | TLS, vDSO, Signale, `statx`, `/proc` |
| L2 | Paketmanager und Netzwerk | Reales Dateisystem, xattrs, Sockets, TLS, GPG |
| L3 | systemd als PID 1 | cgroups, Namespaces, netlink, neue Mount-API |
| L4 | Desktop | DRM/KMS, Eingabe, Wayland/X11, Software-Mesa |
| L5 | Beschleunigte GPU | Echter Treiber, Firmware, Render-Node |
| L6 | Linux-/NVIDIA-Module | Linux-KABI, außerhalb der Reichweite der meisten |

Die vergleichende Evidenz passt zur Skala: KontsnorOS führt Arch/Alpine mit 150+ Syscalls und Framebuffer aus, und FluOS deckt statische musl-Binärdateien mit ~100 Aufrufen ab; Zinnia, Ferrite, Rux und Ferrix dokumentieren Wayland- oder X11-Sitzungen (L4); L5 verlangt GPU-Treiber mit Firmware, wie die Gen9-Engine von Nyx oder der optionale NVIDIA-Stack von Ferrite; L6 bedeutet das Laden von Linux-Modulen, was die meisten Rust-Kernel nicht übernehmen.

## 4. Fehlerpolitik, Abweichungen und Identität

Die Fehlerpolitik folgt drei Regeln: `-ENOSYS` für Nicht-Implementiertes zurückgeben, niemals einen falschen Erfolg; einen korrekten Stub von einer gefährlichen Annäherung unterscheiden; und jedes in Logs beobachtete `ENOSYS` einordnen zwischen Implementieren, Ersetzen durch den passenden Stub oder Dokumentieren als harmlos. Jede bewusste Abweichung von Linux wird mit Grund, Auswirkung, betroffenen Tests und Datum erfasst. Rux führt 38 solcher Einträge als institutionelles Gedächtnis der Kompatibilität.

Die Identität wird in zwei Schichten getrennt. Die Kompatibilitätsschicht wird von libc, systemd und Skripten konsumiert: `uname(2)` mit `SYSNAME=Linux`, `/proc/version` und `/proc/sys/kernel/{ostype,osrelease,version}`. Die Distributionsschicht — `/etc/os-release`, `/usr/lib/os-release`, `/etc/issue`, MOTD und Login — präsentiert die eigene Marke. Eine Linux-Version zu fälschen, um systemd-Warnungen zu verbergen, wie das Taint `old-kernel`, das eine Version `0.1.0` hervorruft, bricht das Vertrauen in die Identität; richtig ist, die Ausnahme zu dokumentieren und die Warnung zu belassen.

| Quelle | Typischer Konsument | Schicht |
|---|---|---|
| `uname(2)` | libc, systemd, Skripte | Kernel-ABI |
| `/proc/version`, `/proc/sys/kernel/*` | Userspace-Werkzeuge | Kernel-ABI |
| `/etc/os-release`, `/usr/lib/os-release` | Login, Distributionswerkzeuge | Distribution |
| `/etc/issue`, MOTD | Login-Konsole | Präsentation |

## 5. Syscall-Oberfläche nach Bereichen

| Bereich | Repräsentative Aufrufe | Semantische Anforderung |
|---|---|---|
| Prozesse, Threads und Signale | `clone`/`clone3`, `fork`, `vfork`, `execve`, `wait4`/`waitid`, `pidfd`, `rt_sig*`, `signalfd` | Flags `CLONE_*`, Vererbung, `siginfo`, `SA_RESTART` |
| Speicher | `brk`, `mmap`, `munmap`, `mprotect`, `mremap`, `madvise`, `msync`, `memfd_create` | COW, Demand Paging, Sealing, Kohärenz |
| Dateien und Mounts | `openat`, `openat2`, `statx`, `getdents64`, `*at`, xattrs, `fsopen`/`fsconfig`/`fsmount`/`move_mount` | Auflösung, Berechtigungen, Atomarität |
| Netzwerk und IPC | `socket`, `AF_UNIX`, `AF_INET`, `AF_NETLINK`, `sendmsg`/`recvmsg`, `epoll`, `eventfd`, `timerfd` | Credentials, `SCM_RIGHTS`, Edge-Triggered |
| System, Zeit und Kontrolle | `uname`, `sysinfo`, `getrandom`, `clock_*`, Capabilities, `seccomp`, `ioctl` | Identität, CSPRNG, Filter |

Die Breite ist nicht gleichbedeutend mit Desktop-Fähigkeit. DragonOS deckt Namespaces, cgroup2, seccomp, eBPF und netns ohne DRM oder Wayland ab; Rux gibt 349 Syscalls an, Asterinas mehr als 240, Moss 109 auf AArch64 und KontsnorOS 150+, während Desktop-Software von einer sehr konkreten Teilmenge und ihrer exakten Semantik abhängt.

## 6. vDSO, Zeit, ELF und Pseudo-Dateisysteme

Eine vDSO stellt `clock_gettime`, `gettimeofday`, `time` und `getcpu` auf einer zwischen Kernel und Userspace geteilten Datenseite mit Sequenzprotokoll bereit; existiert sie nicht, müssen die äquivalenten Syscalls das Ergebnis erhalten. Die Zeit wird mit TSC, HPET oder LAPIC kalibriert, und POSIX-Timer und `nanosleep` müssen real sein, keine aktiven Warteschleifen.

Der ELF64-Loader muss `PT_LOAD`, `PT_INTERP` für `ld.so`, PIE/`ET_DYN` mit Bias, Static-PIE, `auxv` mit `AT_RANDOM`, `AT_EXECFN`, `AT_PLATFORM` und `AT_SYSINFO_EHDR` sowie einen ausgerichteten Anfangs-Stack abdecken. Bei Pseudo-Dateisystemen veröffentlicht `/proc` reale Zustände, `/sys` bietet Symlinks, Attribute und beschreibbares `uevent`, und `/dev` liefert devtmpfs, Konsolen, PTYs und `/dev/shm`; es ist nicht sinnvoll, Nur-Lesen zu erzwingen, wenn systemd schreibt, und `statx` muss `STATX_ATTR_MOUNT_ROOT` mit kohärenten `st_dev`/`st_rdev` melden.

## 7. Kompatibilitätsprüfung und lehrreiche Fehler

Die Prüfung kombiniert Host-Tests für Strukturen und Parser, Gast-Tests für Syscalls, differenziellen Vergleich derselben Binärdatei auf dem Linux-Host und dem Zielkernel — Ausgabe, `errno`, Felder und Effekte — sowie Teilmengen von LTP (`syscalls/`, `fs/`, `mm/`, `sched/`). Ferrite verwendet diesen Vergleich in `compare.sh`; Rux meldet 1.139/1.869 LTP-Fälle, 2.706 eigene Fälle und 38 registrierte Abweichungen; Moss verwendet `usertest`. `strace` und reale Logs zeigen, was zu implementieren ist, statt zu raten.

| Fall | Ursache | Lehre |
|---|---|---|
| `poll`/`epoll`/Deadlines | Completion im Slot des aufrufenden Threads | Die Wartezeit an den Gruppenführer binden (`resource_slot_for`) |
| `/proc/<pid>/status` | Leere Masken `SigPnd`, `SigBlk` | Realen Zustand veröffentlichen; systemd schlug beim Start fehl |
| `brk` Shrink | Gab vollständig freie Frames nicht frei | Heap-Korruption in PID 1 |
| `mremap` fehlend | Mesa und LLVM hängen davon ab | Das Triage von `ENOSYS` leitete seine Implementierung |
| AF_UNIX | `SEQPACKET`, sockaddr ohne NUL, oberflächliches `SCM_RIGHTS`, `SIOCOUTQ` mit `ENOTTY` | dbus-broker und systemd-coredump verlangen das Detail |
| Static-PIE und `ld.so` | `ET_DYN` ohne `PT_INTERP` ohne Bias und vollständiges `auxv` | `ldconfig` und dynamisches glibc hängen davon ab |
| Netlink-ACK | `nlmsg_pid` und Padding falsch | iproute2 und NetworkManager schlagen fehl |

## 8. Vergleich der Ansätze

| Projekt | ABI | Strategie und Userland | Kompatibilitätslehre |
|---|---|---|---|
| Rux | Linux als Spezifikation (349 Syscalls) | Ubuntu 22.04 GNOME und 24.04 mit systemd | LTP im Gast, registrierte Abweichungen |
| Ferrite | Linux x86_64 direkt (glibc/musl) | Arch-Stil mit PKGBUILDs, labwc | Differenzielle Suite und Self-Host als Stresstest |
| Zinnia | POSIX + Linux-/BSD-Erweiterungen | Eigener Bootstrap im Stil von Void/XFCE | Gemeinsame ELF-Module und Toolchain-Kosten |
| justOS | Linux-Übersetzung + Wine | Debian-Pakete auf JustFS | Test mit Stock-Wayland-Client |
| Scarlet | Multi-ABI auf gemeinsamen Objekten | Debian-/Android-Bundles, `wayland-bridge` | Übersetzung im Userspace isolieren |
| Asterinas | 240+ Linux-Syscalls, ohne Linux-Module | AsterNixOS, OSDK | Framekernel; Wayland noch offen |
| Ferrix | Linux-Teilmenge + native ABI | Eigenes Userland und Debian-Binärdateien | Separierbare Linux-Persönlichkeit zur Kostenmessung |
| Moss | Linux AArch64, 109 Syscalls | Arch/Alpine AArch64 | `async fn` in blockierenden Syscalls |

## 9. Fallstudie: Kavrion und X

Kavrion reimplementiert die Userspace-ABI von Linux x86_64 und nicht die KABI; es lädt keine `.ko`-Module. Die Identität lebt in `kernel-abi/src/identity.rs`: `SYSNAME=Linux`, `PRODUCT=Kavrion`, `PRODUCT_VERSION=0.1.0`, `RELEASE=0.1.0-kavrion` und `VERSION=#1 Kavrion 0.1.0`, konsumiert von `uname(2)`, `/proc/version` und `/proc/sys/kernel/{ostype,osrelease,version}`. Die Distributionsschicht (`/etc/os-release`, `/etc/issue`, MOTD, Login) zeigt X + Kavrion; die geltende Politik entfernt „Linux“ aus der sichtbaren Marke und reserviert es für die Kompatibilität. Das Taint `old-kernel` von systemd wegen der Version `0.1.0` wird als harmlos akzeptiert und nicht mit einer falschen Version verborgen.

Der Dispatch ist in `repos/kernel/src/syscall/` mit Unterverzeichnissen `fs/`, `fs_extra/`, `misc_extra/`, `net/`, `time/`, `xattr/` und `namespace/` sowie `numbers.rs` und `mount_api.rs` organisiert. Die ABI-Strukturen verwenden `#[repr(C)]` mit `size_of`/`offset_of`-Tests; Benutzerzeiger und -längen werden validiert und mit `copy_from_user`/`copy_to_user` kopiert; Nicht-Implementiertes gibt `-ENOSYS` zurück oder `EINVAL`/`ENOTTY`, wenn es angebracht ist. Das Triage der Logs `kernel: enosys NNN` klassifiziert jeden Fall zwischen Implementieren, korrektem Stub oder harmlos; historische Nummern sind 25 (`mremap`), 81 (`fchdir`), 164, 221, 248, 251/252 (`ioprio_*`), 275 (`splice`), 303, 321, 326, 334, 437 (`openat2`), 463 und 467 (`open_tree_attr`), deren aktueller Status in `numbers.rs` und in aktuellen Logs bestätigt werden muss.

| Stufe | Status 2026-12 in Kavrion |
|---|---|
| L0–L3 | In QEMU validiert, einschließlich systemd 262 als PID 1 |
| L4 | Teilweise: Software-Wayland mit Hyprland/Quickshell als Testfall |
| L5–L6 | Außerhalb des MVP |

Die Tests sind Host-Tests (Strukturen, Parser, Berechtigungen, reine Syscalls) und Gast-Tests, mit Fixtures, die dieselbe Operation auf dem Linux-Host und in Kavrion ausführen und Ausgabe und `errno` vergleichen, plus `strace`, wenn verfügbar. Die Smokes decken systemd 262 bis Multi-User/Login, NetworkManager, dbus-broker, udev, Sandbox, TPM/Secure Boot in QEMU/OVMF und KMA ab. Jede Abweichung wird mit einem Test verlinkt und jedes `ENOSYS` klassifiziert. Erklärte Grenzen: ohne KABI und `.ko`, partielles `ptrace`, Fälle wie 467 als harmlos oder nicht implementiert dokumentiert, und eine breite differenzielle Suite mit lokalen LTP- und xfstests-Teilmengen steht noch aus.

## Schlussfolgerungen

Linux-Kompatibilität ist ein beobachtbarer und kumulativer Vertrag: Nummern, Strukturen, Flags, Fehler und Effekte müssen übereinstimmen, auch wenn die interne Architektur abweicht. Die Trennung zwischen Userspace-ABI, KABI und Distributionsidentität erlaubt die Ausführung bestehender Binärdateien, ohne die Marke zu fälschen oder das interne Modell von Linux zu übernehmen. Die Stufen L0–L6, die Erfassung von Abweichungen und die differenzielle Verifikation verwandeln Kompatibilität in messbare Evidenz; die Semantikfehler bei Signalen, `poll`, `brk`, `mremap` oder AF_UNIX zeigen, dass die breite Schnittstelle nicht ausreicht, wenn die Details nicht respektiert werden. Es bleibt, LTP-, xfstests- und differenzielle Suites homogen zu vergleichen.

---

*Serie «Die Grenze des Kerns»: [Index](../introduccion-y-metodo/) · vorheriger: [Organisationsmodelle und Vertrauensgrenze — Die Grenze des Kerns — II](../modelos-de-kernel-y-frontera-de-confianza/) · nächster: [Speicher, Prozesse und IPC — Die Grenze des Kerns — IV](../memoria-procesos-e-ipc/).*
