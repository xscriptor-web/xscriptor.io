---
title: "Größen, Leistung und Validierung — Die Grenze des Kerns — X"
description: "Untersuchung von Messungen zu Größe, Start und Leistung, Speicherbudgets, Testpyramide, differenzieller ABI, Fuzzing, formaler Verifikation und Reproduzierbarkeit."
keywords: ["Leistung", "Benchmark", "Start", "QEMU", "OVMF", "KVM", "differenzielle ABI", "Fuzzing", "formale Verifikation", "Reproduzierbarkeit", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 10
categories: ["Technologie", "Forschung", "Betriebssysteme", "Leistung & Tests"]
image: "/images/blog/nucleo-frontera-10.webp"
---

# Größen, Leistung und Validierung — Die Grenze des Kerns — X

## Zusammenfassung

Dieser Teil prüft, wie ein Kernel gemessen und validiert wird: Bedingungen, Größen, Binärdateien, Images, Speicher, Startleistung, Testpyramide, differenzielle ABI, Fuzzing, formale Verifikation und Reproduzierbarkeit. Er nutzt Kavrion/X (2026-12-17/20) als abgegrenztes Beispiel und vergleicht Rux, Ferrite, Ferrix und Asterinas.

## 1. Messmethode und Evidenzstufen

Die Zahlen sind eine Momentaufnahme: Code und Binärdateien vom 2026-12-20; Leistung und Tests aus dokumentierten Messungen (2026-12-17/19), mit Profil, Maschine, Last und Version. Die Evidenz reicht von E1 (lokale Messung mit Log) und E2 (grüner Test) bis E3 (dokumentiert), E4 (selbst deklarierte Fähigkeit) und E5 (Gerücht); ein E1 wird nicht verallgemeinert.

Ein festes Szenario ist Pflicht: Release- oder Debug-Profil (~3× langsamer und erschöpft Timeouts), KVM oder TCG, CPUs/RAM, Version und Timeout. Jede Validierung erfasst Befehl, Profil, Beschleunigung, CPUs/RAM, Log, Markierungen, Fehler, Warnungen, Datum und Version; ohne das ist ein „Grün“ keine Evidenz.

Die Methode trennt Phasen (Firmware, Stub, Kernel, initramfs, systemd und erste Nutzung), wiederholt für Bereich und Median, stellt die Wanduhrzeit `Startup finished in ...` gegenüber, erfasst Logs und vergleicht mit demselben Rootfs und derselben Hardware.

Für den Vergleich von Quellen gibt es Stufen A (Code, Dokumentation und eigene Messungen), B (Repositories und öffentliche Dokumentation anderer Kernel) und C (Zusammenfassungen und Notizen). Externe Zahlen werden mit Tests, Releases und Logs abgeglichen; Befehl und Umgebung zu veröffentlichen und auf beiden Seiten denselben Maßstab anzulegen, sind Anforderungen der Vergleichbarkeit.

## 2. Codegrößen und Grenzen

Zeilen messen keine Qualität; sie bemessen Aufwand und relatives Gewicht. Da die Kriterien variieren (Inline-Tests, Generiertes, Userland, Kommentare), erfordert der Vergleich dasselbe Kriterium oder `cloc`/`tokei`. Die Messung (2026-12-20) zählt `.rs`-Dateien mit Inline-Tests, Leerzeilen und Kommentaren und schließt `target/`, `vendor/`, `.local/`, Werkzeuge und Skripte aus.

| Komponente | `.rs`-Dateien | `.rs`-Zeilen |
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
| **Gesamt** | **733** | **284.791** |

Der Großteil liegt in den Diensten (`kernel`, `kernel-fs`, `kernel-drivers`, `kernel-net`); die TCB (`kernel-core`/Architektur und `kernel-abi`/`boot`) ist ein kleiner Bruchteil, konsistent mit dem Framekernel. Grenzen: 600 Zeilen weich und 800 hart; `unsafe` außerhalb der TCB verboten (dokumentierte Schuld für Loader, Kopien und init), Ziel < 5 %; 14 Mitglieder, 13 Repositories; Rust 1.100.0; Targets `x86_64-unknown-none`/`x86_64-unknown-uefi`; Abhängigkeit `uefi = "=0.42.0"`.

Außerhalb des Falls summiert Rux 454k Zeilen (453.501 in `kernel/`, 97 % Rust), `unsafe` von 4.427 Zeilen (1,16 %, 21 geprüfte Dateien), 349 Syscalls und ~2.706 Fälle; Asterinas übersteigt 250k (~200k Rust) mit TCB ~14 % in OSTD, 240+ Syscalls und 4 Architekturen; Ferrite liegt bei rund 60k Rust-Zeilen zwischen Kernel, UEFI-Loader und vDSO; Zinnia nennt 14,60 s Build und ~7.390 Dateien/4,0 GiB. Kavrion bleibt im kleinen oder mittleren Bereich; Zeilen messen keine Qualität.

Zeilen spiegeln auch weder Generierung, Abdeckung noch Schwierigkeit wider: Rux und Asterinas begleiten die Zahl mit `unsafe`-Budget, Syscalls und Tests. Sie dienen dem Aufwand, nicht der Korrektheit.

## 3. Binärdateien, Images und Speicherbudget

Die Binärdateien hängen von Release/Debug, Features und Konfiguration ab; die Images vom Profil und vom Eingebetteten. Die Zahlen (2026-12-20) sind `stat` einer Release-Version.

| Artefakt | Größe |
|---|---:|
| `kernel-uefi.efi` Release | 3.653.120 B (~3,48 MiB) |
| `initramfs.cpio` offiziell | 13.312 B (~13 KiB) |
| `vmlinuz-linux` + `initramfs-linux.img` Live | 17.478.144 B (~16,7 MiB) + 247.748.458 B (~236 MiB) |
| Online-ISO | ~1,2 GiB |

Die Live-Zahlen stammen von Linux/archiso und das offizielle initramfs enthält kein Rootfs. Frühere Zahlen (`BOOTX64.EFI` ~4,6 MiB, initramfs ~20,1 MiB) sind andere Konfigurationen, keine Widersprüche, wenn Datum und Profil angegeben werden.

| Ressource oder Grenze | Wert |
|---|---|
| Benutzer-Hochregion | 1 GiB |
| Page Cache global | 4096 Seiten = 16 MiB, Bypass ≥128 KiB |
| `dir_cache` / Read-ahead ext4 | 16.384 LRU-Einträge / 8 Blöcke |
| UEFI-Heap | 512 MiB |
| Prozesse / fds / Pfad | 2048 / 4096 / 4 KiB |
| VM-RAM / Idle-Ziel | 4–16 GiB / < 128 MiB |

Das Image- und Speicherbudget wird schichtweise festgelegt: Kernel, initramfs, Rootfs und Laufzeitzustand. Live-Images werden vorsichtig verglichen, weil das archiso-initramfs Firmware und Module enthält und das komprimierte Rootfs die Gesamtsumme dominiert; Projekte wie vibeOS (10,8 MiB) oder justOS (A/B von 24 MiB) optimieren das gesamte Deployment. Speicherwerte sind Design-Obergrenzen und müssen mit echtem RSS abgeglichen werden; die 16-KiB-Stacks mit Guard Page von Rux sind externe Referenz.

## 4. Startleistung, Operationen und Regressionen

| Datum und Szenario | Start | Aufschlüsselung |
|---|---|---|
| 2026-12-17, installiertes Image KVM | ~28 s Wanduhr bis Login | `Startup finished in 250 ms (kernel) + 24,897 s (userspace) = 25,148 s`; local-fs 11,793 s; sysinit 22,375 s |
| 2026-12-19, Vollprofil installiert KVM | `Startup finished` 3,65–4,37 s (Median 3,82 s); Login 5,62–6,71 s (Median 5,81 s) | Kernel 124–156 ms + Userspace 3,52–4,22 s |
| Linux auf demselben Rootfs | gesamt 6,3–8,2 s; Login 9,5–13,7 s | Userspace ~2,8 s; Kernel+initrd 3,4–5,3 s |

Der Flaschenhals der 28 s lag im Userspace und FS, nicht im Kernel; die Gewinne kamen aus Caches, systemd und Diensten. Kavrion gewinnt bei Kernel+Init und gesamt/Wanduhr; Linux bei reinem Userspace. Die Zahlen 28 s und 3,8 s sind verschiedene Konfigurationen.

Optimierungen: `dir_cache` ext4 (LRU 16.384) und Inode-Cache mit schwachen Referenzen senkten `stat /usr/bin/ls` von 1,004 ms auf 0,068 ms und `scandir+stat /usr/bin` von 1.365,6 ms auf 186,7 ms; hinzu kamen Page Cache mit Bypass, Read-ahead, ext4 in-place mit gecachten getdents/readdir und `timeout 0`.

Ziele: trivialer Syscall ~0,66 µs (< 1 µs in QEMU); Start zum Rootfs < 5 s (~3,8 s in KVM); `cyclictest` p99 < 1 ms. Eine Regression > 10 % pro Release erfordert Untersuchung; automatische Wächter für alle Metriken fehlen.

Leistung wird anhand von Budgets pro Subsystem (Alloc/Reclaim, Scheduler, FS, IRQ, IPC) und Wächtern in CI beurteilt, nicht anhand eines einzigen Starts. Rux veröffentlicht Scheduler-Latenzen (Pick 89–98 ns, Lock 241–273 ns, Kontextwechsel 1,23 µs) und Gates; Ferrite testet bis zu 24 CPUs mit Run Queues und Tickless. Ein Soak über Stunden mit 4 CPUs und null Paniken misst Stabilität, nicht Geschwindigkeit; beide Achsen zählen, und Optimieren ohne Profil verbessert meist den falschen Teil.

## 5. Testpyramide, Suites, Builds und Smokes

Eine Anforderung ohne Test ist nicht implementiert; Qualität wird anhand ausführbarer Meilensteine, abgedeckter Regressionen und reproduzierbarer Evidenz gemessen.

| Ebene | Was geprüft wird | Wo | Evidenz |
|---|---|---|---|
| 1 | Reine Logik: FS, Parser, Allokatoren, ABI, Netzwerk | Host | `cargo test`, Property-Tests |
| 2 | Syscalls und ABI gegenüber Linux | Host und Gast | Fixtures, differenziell, LTP/strace |
| 3 | Start, initramfs, Shell, systemd, Login | QEMU/OVMF | Smokes und Serienlogs |
| 4 | Pakete, Netzwerk, Mesa/Wayland, KBI | QEMU/OVMF | xpm, NetworkManager, Smokes |
| 5 | Installation und installiertes System | QEMU/OVMF | xinstall, cidata, E2E |
| 6 | Stress, Chaos, formal, Hardware, Leistung | Host, QEMU, Labor | SMP, Power-Cut, Soak, Loom/Kani/Miri |

Die Pyramide folgt den Kosten: Host-Tests fangen Parser, Allokatoren und Layouts; QEMU/OVMF-Smokes decken Start und Integration ab; Hardware und Soak bleiben für das Nicht-Simulierbare reserviert. Ferrix trennt reine Logik in `src/lib` für Fuzz, Miri und Loom; Ferrite integriert SMP-Lockdep und Differenzialtests. Ohne Negativkontrolle und Log belegt ein Test nicht, was er abdeckt.

Host-Prüfungen: `cargo fmt --check`, `cargo test --workspace --offline -- --test-threads=1`, `cargo clippy --workspace --all-targets --offline -- -D warnings`, UEFI-Clippy (`--features uefi --bin kernel-uefi` Target `x86_64-unknown-uefi`) und `cargo check --target x86_64-unknown-none`; ohne `--all-features`.

| Suite (2026-12-19) | Ergebnis |
|---|---|
| Workspace | 2797 ausgeführt, 0 Fehler, 1 ignoriert |
| `kernel-packaging/tests/run.sh` | grün (≥204 Checks zuvor) |
| `mkxiso` / `xpm` / `xpkg` / `xpm-aur` | 729 rootless / 585 / 335 / 83 |
| `sb-sign-test` | ohne Werkzeuge überspringbar; nicht als grün zählen |

Frühere Stände (2026-12-17): Kernel 940, kernel-fs 340, kernel-abi 45, ext4-ro 31; die Gesamtzahl stieg auf 2592 und dann 2797.

Builds: Kernel `x86_64-unknown-none --release`, UEFI-Stub `--features uefi`, Image/ESP `xtask image`, Ausführung/Aufnahme `xtask run`/`screenshot`, Quellen `xtask dist`. Release ist für F6 Pflicht (Debug ~3× langsamer); Änderungen an Fixtures erfordern den Neubau des initramfs.

QEMU/OVMF-Smokes: `boot-smoke`, `matrix-smoke`, KMA, filemap, PTY, Mesa, Wayland, Sandbox, high, TPM und Secure Boot. Die Matrix kreuzt KVM/TCG; CPUs 1/4/8; RAM 512 MiB/4/16 GiB; OVMF UEFI, TPM oder Secure Boot; Festplatte virtio-blk/NVMe/AHCI; Eingabe virtio-input/xHCI/PS/2; Netzwerk virtio-net/e1000e/r8169; GPU virtio-gpu 2D/headless/GOP; Build Release/Debug; Start Kernel+initramfs, KBI+systemd-boot oder ISO UEFI/BIOS.

## 6. Differenzielle ABI, Chaos, formale Verifikation und Reproduzierbarkeit

Die differenzielle ABI führt dieselbe Binärdatei oder Operation auf Linux-Host und Gast aus und vergleicht Ausgabe, `errno`, Structs und Effekte; es ist das Muster von Ferrite (`compare.sh`), Lynux und OchraOS. Jede Divergenz wird registriert (Rux: 38 Einträge); Suites vom LTP-Typ (`syscalls/`, `fs/`, `mm/`, `sched/`) dienen als *forcing function* (Rux: 1.139/1.869 LTP und 2.706 Fälle). Ergänzt werden sie durch `strace`, Fixtures und `#[repr(C)]`-Tests.

Lehrreiche Bugs: Poll-/Epoll-Completions im Thread-Slot statt beim Leader verursachten Fehler in GLib/NetworkManager und falsche `POLLNVAL`; `/proc/status` ohne Signal-Masken brach systemd; `brk`-Shrink korrumpierte den Heap von PID 1; `execve` von Static-PIE erforderte ET_DYN ohne `PT_INTERP` und auxv; `mremap` war für Mesa/LLVM nötig.

Stress, Chaos und Formal: `cargo-fuzz` deckt Parser für ELF, cpio, ext4, Netzwerk, ACPI und Ioctls ab, mit Korpus und Regressionen; syzkaller wartet auf eine stabile L2/L3-Oberfläche. Fehlerinjektion trifft Allokation, IRQ, DMA und FS, mit totem QEMU während Schreibvorgängen und Prüfung von `e2fsck`/Mount; SMP-Stress deckt Locks, Migration, IPIs und TLB-Shootdown ab. Ferrix prüft btrfs mit `btrfs check` nach Hunderten von QEMU-Abbrüchen. Loom und SPIN modellieren PI-Mutexe, Timer, Locks und Scheduler (Rux: 8 Loom und 4 SPIN); Kani, CBMC und Miri greifen `unsafe`, Refcounts, Seitentabellen und Parser an (Rux: 164 Kani; Ferrite: Loom/Kani/CBMC); der Soak verlangt Stunden mit 4 CPUs und null Paniken (Rux: 2.100 s für GNOME).

Die formale Priorität folgt den Fehlerkosten: futex, PI-Mutex, Seitentabellen, Timer und Allokatoren vor dem gesamten Kernel. Kani und CBMC prüfen `unsafe` und Refcounts; Loom und SPIN erkunden kleine Interleavings; Miri erkennt `undefined behavior`; Fuzzing deckt nicht vertrauenswürdige Eingaben ab. Die Modelle müssen nahe am Code bleiben.

Reproduzierbarkeit: Offline-Build mit `vendor/` und `rust-toolchain.toml`; `SOURCE_DATE_EPOCH`; reproduzierbare Timestamps in mksquashfs, invariante Serial-/Volume-IDs in FAT, deterministisches tar/cpio, deterministisches PE/GRUB-SBAT und verglichener Doppel-Build; SBOM (`pkglist`, `sbom.spdx.json`), SHA-256/512, GPG-/CMS-/PE-Signaturen, Secure Boot und TPM. Release-Schlüssel außerhalb des Repositories; Laborschlüssel sind keine Produktionsschlüssel.

## 7. DoD, Berichterstattung und Kultur vergleichbarer Evidenz

Eine operative Definition von „fertig“ verlangt sauberes Format; grüne Tests des Workspace oder betroffenen Crate; Clippy ohne Warnungen sowie Clippy/Check für UEFI und `x86_64-unknown-none`; betroffene Smokes und F6-Release; aktualisierte Dokumentation; Sicherheitscheckliste ohne Verstöße bei Größe, `unsafe` oder Abhängigkeiten; und verlinkte Evidenz (Logs, Befehle, Ergebnisse). Zur Berichterstattung gehören geänderte Dateien, APIs, Tests, Ergebnis von `check`/`test`, Lint, Smokes mit Befehl, Profil, Beschleunigung, Timeout und Log, Einschränkungen, aufgeschobene Arbeit und Dokumentation.

Die vergleichende Kultur unterscheidet die Reifen: Rux veröffentlicht ein `unsafe`-Budget mit Gate, 1.190 Host-Tests (118 Property-Suites), 164 Kani, 8 Loom, 4 SPIN, nächtliches Miri, LTP, 38 Divergenzen und GNOME-Soak; Ferrite hat 9 Suites (ABI, Netzwerk, ext4/JBD2, USB, SMP-Lockdep, Parser, Loom/Kani), `compare.sh`, `selfhost.sh`, Fuzzer, Soak und netconsole; Ferrix verifiziert Stufen mit Negativkontrollen, Fuzz/Miri und `btrfs check` nach Hunderten von Abbrüchen; Asterinas nutzt OSDK, `ktest` und xfstests; Moss, 230+ Tests und `usertest`. Die Negativkontrolle ist Methode: die Prüfung brechen und sehen, dass der Test fehlschlägt.

Grenzen zu veröffentlichen ist Teil der Evidenz: glaubwürdige Projekte erklären, was nicht fertig ist. Ohne Grenzen oder Logs verlieren spektakuläre Zahlen an Vertrauen; Reproduzierbarkeit wiegt mehr als Größenordnung. Bei Kavrion gelten die Zahlen für die angegebenen Snapshots.

## 8. Fallstudie: Kavrion und X

Validierungsstand am 2026-12-20:

| Bereich | Letzte Evidenz |
|---|---|
| Host-Workspace | 2797 Tests, 1 ignoriert; fmt/clippy sauber (2026-12-19) |
| Werkzeuge | xpm 585, xpkg 335, xpm-aur 83; mkxiso 729; Packaging grün |
| ISO-Start | UEFI GRUB verifiziert; Live-Kernel zeigt Linux-Version |
| Online-Autoinstallation | 41 Kernpakete und 42 mit `cowsay`, `KAVRION_INSTALL_DONE`, X-Identität |
| Full + Hyprland | 111 Pakete, 117 Checks; nicht auf ISO 2026-12-20 wiederholt |
| Installer / Hardware | interaktiv in VM ausstehend; Hardware und GPU außerhalb des MVP |

E2E: Das historische Offline-Image installierte den Kern mit ~210 Paketen (36 Pflichtpakete) in ~46–58 s und startete in ~28 s; das Online-ISO vom 2026-12-20 schloss den Kern mit 41 und Kern+`cowsay` mit 42 bis `KAVRION_INSTALL_DONE` mit X-Identität ab; `full`+Hyprland zuvor (111 Pakete, 117 Checks, AUR) wurde nicht wiederholt. Das installierte System wird getestet, indem die Festplatte mit UEFI/OVMF gestartet wird (systemd-boot → KBI → Kavrion → initramfs → ext4 → systemd → Login) und Identität, `systemctl --failed`, `journalctl -b`, Netzwerk und Shell geprüft werden, einschließlich der Regression der Signal-Masken in `/proc/<pid>/status` (`SigPnd/ShdPnd/SigBlk/SigIgn/SigCgt`).

Offene Grenzen: interaktiver Installer, sichtbare Marke ohne „Linux“, physische Hardware, beschleunigte GPU, Bit-für-Bit-Reproduzierbarkeit, Release-Signatur, physisches TPM und Wiederholung von `full` auf dem aktuellen ISO.

## Schlussfolgerungen

Messen und Validieren sind Teil des Kernel-Designs: Sie verlangen festgelegtes Szenario, getrennte Phasen, Wiederholung, Logs und fairen Vergleich. Die Binärdatei ist moderat, der Start-Flaschenhals lag in FS und Userspace, und Caches dominierten die Verbesserung; Leistungsziele müssen zu automatischen Wächtern werden. Reife Validierung kombiniert Host-Tests, differenzielle ABI, QEMU/OVMF-Smokes, E2E, Chaos, Fuzzing, formale Modelle, Reproduzierbarkeit und echte Hardware. Kavrion deckt Host, Smokes und Online-E2E ab; es fehlen eine breite differenzielle Suite, LTP/xfstests, langer Soak, physische Hardware, Signatur und vollständige Reproduzierbarkeit.

---

*Serie «Die Grenze des Kerns»: [Index](../introduccion-y-metodo/) · vorheriger: [Boot, Paketierung und Lebenszyklus — Die Grenze des Kerns — IX](../arranque-empaquetado-e-instalacion/) · nächster: [Stand der Technik: Rust-Kernel — Die Grenze des Kerns — XI](../estado-del-arte-kernels-rust/).*
