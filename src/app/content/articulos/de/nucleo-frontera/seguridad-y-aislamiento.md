---
title: "Sicherheit und Isolierung — Die Grenze des Kerns — V"
description: "Überprüfung des Bedrohungsmodells und der Vertrauensgrenzen in Kerneln: TCB und unsafe-Budget, Speicherschutz, Zugriffskontrolle, IOMMU, Verifikation und Fall Kavrion."
keywords: ["Kernel-Sicherheit", "Bedrohungsmodell", "vertrauenswürdiger Kern", "Framekernel", "unsafe in Rust", "W^X", "SMEP SMAP UMIP", "seccomp BPF", "Capabilities", "IOMMU", "Secure Boot TPM2", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 5
categories: ["Technologie", "Forschung", "Betriebssysteme", "Sicherheit"]
image: "/images/blog/nucleo-frontera-5.webp"
---

# Sicherheit und Isolierung — Die Grenze des Kerns — V

## Zusammenfassung

Dieser Teil behandelt die Sicherheit eines Kernels als Problem von Grenzen: Userspace → Kernel, Kernel → Hardware, Netzwerk → Kernel, Firmware, Build-Kette und Module. Untersucht werden der vertrauenswürdige Kern und das `unsafe`-Budget (monolithisch, Microkernel, *Framekernel*), Speicherschutz, Zugriffskontrolle mit Capabilities, seccomp BPF und Namespaces, Isolierung mit IOMMU, Secure Boot und TPM2 sowie Verifikation mit Kani, Loom, SPIN, Miri, CBMC und Fuzzing. Verglichen werden Ferrix, Asterinas, Ferrite, Rux, Scarlet und weitere Projekte (Snapshot 2026-12-18), mit einer abgegrenzten Fallstudie zu Kavrion (Stand 2026-12-20).

## 1. Bedrohungsmodell und Vertrauensgrenzen

Sicherheit wird anhand der anerkannten Grenzen und der an jeder Grenze angewandten Kontrollen bewertet. Die wichtigste ist Userspace → Kernel: Zeiger, Längen, Deskriptoren, ABI-Strukturen und Netz- oder Gerätedaten kommen aus nicht vertrauenswürdigen Kontexten. Hinzu kommen fünf Grenzen, die oft außerhalb der Analyse bleiben: Kernel → Hardware per DMA, Netzwerk → Kernel in Parsern, Firmware → Kernel, Build → Artefakt und Module → Kernel.

| Grenze | Vertrauen | Minimale Kontrolle |
|---|---|---|
| Userspace → Kernel | nicht vertrauenswürdig | Zeiger/Längen validieren, sichere Kopien, `EFAULT`, Fault Recovery |
| Kernel → Hardware (DMA) | nicht vertrauenswürdig | IOMMU, Deskriptoren validieren, Register-Allowlist |
| Netzwerk → Kernel | nicht vertrauenswürdig | begrenzte Parser, validierte Längen und Offsets, Fuzzing |
| Firmware → Kernel | halb vertrauenswürdig | ACPI, Tabellen, Bereiche und Checksums validieren |
| Build → Artefakt | vertrauenswürdig, wenn signiert | festgelegte Toolchain, Vendor, SBOM, Signaturen, Reproduzierbarkeit |
| Module → Kernel | eingeschränktes Vertrauen | eigene versionierte ABI, Signaturen, minimale Privilegien, reduzierte Symbole |

Die Grenze Userspace → Kernel bilden Hunderte von Syscalls, ioctls, `/proc`, `/sys`, netlink und Sockets, jeweils ein Parser nicht vertrauenswürdiger Daten. Ohne IOMMU schreibt ein defektes Gerät beliebigen Speicher; die Firmware ist halb vertrauenswürdig (Speicherkarte, ACPI, RSDP) und wird validiert; der Build-Kette wird nur mit fester Toolchain und signierten Artefakten vertraut; Module erfordern versionierte ABI, Signatur und reduzierte Symbole.

## 2. Vertrauenswürdiger Kern und `unsafe`-Budget

Der vertrauenswürdige Kern (TCB) ist der Code, dessen Fehler das gesamte System kompromittiert: Seitentabellen und TLB, Kontextwechsel, Interrupts, Synchronisation auf niedriger Ebene, MMIO und DMA, validierte Kopie von und nach Userspace, Laden und Signatur von Modulen sowie früher Boot bis `init`. Alles andere — VFS, Netzwerk, Protokolltreiber, Planung, Syscalls und Sicherheit auf höherer Ebene — kann außerhalb bleiben.

Der Monolith (Linux, BSD, Ferrite, Rux) teilt Adressraum und Privilegien, erreicht direkte Aufrufe und zahlt mit einer großen TCB. Der Microkernel (seL4, Redox, QNX) lässt nur IPC, Planung und Speicher im Kernel, mit Treibern und Dateisystemen in isolierten Prozessen und mehr Kontextwechseln. Der *Framekernel* (Asterinas, Kavrion) behält einen einzigen Adressraum, konzentriert `unsafe` in einem Framework mit sicheren APIs und schreibt die Dienste in sicherem Rust; er erfordert ein solides Framework (kein *Undefined Behavior* aus sicherem Code), ausdrucksstark, minimalistisch und effizient, und scheitert, wenn ein Dienst einen rohen Zeiger oder `unsafe` benötigt.

| Projekt | TCB und `unsafe`-Budget | Kontrolle |
|---|---|---|
| Ferrix | Ringe und Rollen; MMIO-Allowlist | Crate-Schichten, `Driver`/`Resources`, `register_map!` |
| Ferrite | keine formale Aufteilung | lockdep; ABI-, Parser-, Loom/Kani-Suiten |
| Rux | 21 Dateien; 1,16 % `unsafe`-Zeilen | `forbid(unsafe_code)` in 412 Dateien und Maschinen-Gate |
| Zinnia | minimales `unsafe` mit geteilten Modulen | Hinweis auf Nebenläufigkeit, VM, DMA und vtables |
| Asterinas | OSTD, ~14 % des Codes (ATC'25) | sichere APIs, `uaccess`, OSDK, xfstests |
| Kavrion | `unsafe` nur in `kernel-core` und `arch/x86_64` | DAG, `// SAFETY:`, Grenzen 600/800 |

Die Auditierung kombiniert kulturelle Regeln (`forbid(unsafe_code)`, Dateilisten, `// SAFETY:`) und mechanische Gates, die scheitern, wenn `unsafe` außerhalb der Liste auftaucht. Ferrix verbietet `#[path]` und `#[cfg(target_arch)]` außerhalb von `arch/` und begrenzt MMIO mit einem Budget pro Datei. Zinnia warnt, dass weniger `unsafe` nicht mehr Sicherheit bedeutet (Synchronisation, Speicher und DMA bleiben heikel) und dokumentierte Reibungen mit `dyn Trait`/vtables für VFS/DRM. Die sichere ABI stützt sich auf `copy_from_user`/`copy_to_user` mit Validierung von Bereich, Überlauf und Recovery, eingebettet in typisierte APIs.

## 3. Speicherschutz und Fehlerbehebung

W^X gilt in Kernel und Userspace: Eine Seite ist nicht gleichzeitig beschreibbar und ausführbar, außer bei einem JIT, der die Berechtigung in privatem anonymem Speicher ändert (`libffi`, `ctypes`). Der Direct Map ist nicht ausführbar; der Kernel-Text ist RO/X und die Daten RO/NX. SMEP, SMAP, UMIP und NX verhindern, dass der Kernel Userspace-Speicher außerhalb der Kopierroutinen ausführt oder liest, und Guard Pages trennen Stacks und kritische Mappings.

Ein Fehler bei einer Kopie gibt `-EFAULT` zurück und bringt den Kernel niemals zum Absturz. Zuweisungen auf Kernel-Pfaden sind fehlbar; Refcounts und Pins von Page Cache, Shared `mmap` und DMA müssen exakt sein; Grenzen pro Prozess und Objekt verhindern die globale Erschöpfung. KASLR und ASLR zählen nur, wenn sie aktiv und im gültigen Code verifiziert sind. Ferrix dokumentiert eine *Higher-Half*-VM mit W^X, Rux 16-KiB-Stacks mit Guard Page und OchraOS KASLR/W^X als Ziele. KPTI und Spectre/Meltdown bleiben außerhalb des MVP von Kavrion und werden als Grenze deklariert.

## 4. Zugriffskontrolle: Credentials, Capabilities und Sandbox

Das klassische Modell weist Credentials (UID, GID, ergänzende Gruppen) und Capabilities zu, die das Root-Privileg aufteilen. Berechtigungen werden am Nutzungspunkt geprüft: Lesen, Schreiben und Ausführen, Eigentümer/Gruppe/Andere, `setuid`/`setgid`, *Sticky Bit* und Capabilities. *File Capabilities* liegen in `security.capability`; das Ambient-Set bewahrt sie nach `exec` nicht privilegierter Dateien, und *Securebits* steuern Übergänge. Signale, `reboot`, `chroot` und `setpriority` werden per UID oder Capability autorisiert.

seccomp BPF prüft Syscall-Nummer und Argumente, mit lethalem Modus; die Flags `ro`, `nosuid`, `nodev`, `noexec` und `nosymfollow` beschränken einen Baum; `openat2` mit `RESOLVE_*` und `O_NOFOLLOW` begrenzen Ausbrüche; Namespaces isolieren Mount, UTS, PID, User, Netzwerk und IPC; cgroup2 begrenzt und verbucht; LSMs liefern obligatorische Politik. Ein ignoriertes Flag isoliert nichts.

DragonOS vereint Cloud-Funktionen (Namespaces, cgroup2, seccomp, eBPF, kprobes, netns/veth/bridges, nftables, vsock, FUSE) ohne DRM/Wayland: Breite ist weder gleichbedeutend mit Desktop noch mit verifizierter Isolierung. Ferrix entwarf Namespaces von Anfang an, gegenüber dem Aufwand, sie auf globale Tabellen aufzusetzen. Handles mit Rechten (vibeOS, Scarlet, Ferrix mit neun Objekten) validieren einen Index in einer Tabelle und prüfen Rechte bei jeder Nutzung. Scarlet übersetzt Wayland in einem unprivilegierten Prozess (`wayland-bridge`) und FTL platziert die Linux-Kompatibilität in Userspace.

## 5. Hardware-Isolierung: IOMMU, DMA, Boot und Module

Die IOMMU (VT-d, SMMUv3) übersetzt DMA-Adressen und beschränkt jedes Gerät auf seinen Bereich; ohne sie korrumpiert ein defekter Treiber oder ein defektes Peripheriegerät Speicher. Deskriptoren und Längen werden validiert, Register laufen über Allowlists und dem DMA wird nicht vertraut. Der Kernel validiert ACPI, Bereiche, Checksums und seinen `BootInfo`-Vertrag (Magic und Version), ohne dem Loader zu vertrauen oder Daten auszuführen. Secure Boot und TPM2 ergänzen Signaturen, PCR und Recovery; OVMF mit Secure Boot ist keine Produktionskette. Die Grenze Build → Artefakt erfordert feste Toolchain, Vendor, SBOM, Signaturen und Reproduzierbarkeit.

| Modell | Beispiele | Isolierung | Kosten |
|---|---|---|---|
| Treiber im Kernel | Linux, Ferrite, Rux; Asterinas mit `Driver<B>`/`ClassDevice<C>`/`Attr<D>` | volles Vertrauen in den Treiber; große TCB | Leistung und Einfachheit |
| Treiber in Userspace + IOMMU | Ferrix (Ring 3 mit `Job`), qunix im Design, Redox | Absturz und Neustart isoliert; IOMMU obligatorisch | Ringe oder IPC, Lebenszyklus, Treiber-ABI |
| Module mit eigener ABI | Kavrion KMA, ELF-Bibliotheken von Zinnia | eingeschränktes und signiertes Vertrauen; isoliert keinen Speicher | Version, Signatur, Kompatibilität |
| Linux-Module (`.ko`) | außerhalb des MVP von Kavrion | erbt die TCB von Linux | vollständige KABI und enormer Umfang |

Ferrix verlagert Treiber in *Ring 3*: `devmgr` startet jeden als Prozess mit `IoMapping` pro BAR, `Interrupt` gebunden an einen `Port`, `Vmo` für DMA mit IOMMU-Domäne und `Channel` zum Kernel; der Datenpfad nutzt geteilte Ringe und eine Bell-Tür, und die `Job` erlauben, einen hängenden Treiber zu beenden und neu zu starten. Asterinas reduziert Fehlerklassen mit seinem typisierten Gerätemodell (Bus, Gerät, Klasse und sysfs-Attribut ohne *Downcasts*). Ferrite wendet konservative *Bring-up*-Politiken an: PCI-Blocklist, NVMe nur lesend bis zur Verifikation beider GPT-Kopien, Allowlist administrativer Befehle und geordnetes Herunterfahren bei Panik. Die Regel bei Modulen ist eine eigene, versionierte, signierte und von der Linux-ABI getrennte ABI; `.ko` oder DKMS zu laden ist ein anderes Projekt.

## 6. Verifikation, Fuzzing und Evidenz

Die Verifikation priorisiert das Kleine und Gefährliche: futex, Seitentabellen, Timer, Allocatoren und Refcounts. Kani und CBMC prüfen `unsafe`-Funktionen und Refcounts; Loom und SPIN modellieren Nebenläufigkeitsprotokolle; Miri erkennt *Undefined Behavior* in reinem Code; lockdep und Debug-Prüfungen überwachen die Synchronisation; Fuzzing deckt Parser für ELF, cpio, ext4, Netzwerk und ACPI ab. Keines beweist den gesamten Kernel.

Die Evidenz wird nach Aussage organisiert: Ein „Grün“ ohne Befehl, Profil, Beschleunigung (KVM oder TCG), CPUs, RAM, Timeout und Log ist keine Evidenz, und ein Test, der nicht scheitern kann, beweist nichts — daher die Negativkontrollen. Ferrite kombiniert neun Suiten (ABI, Audio, Netzwerk, ext4/JBD2, USB, CUDA, SMP-lockdep, Parser und Loom/Kani), differenziellen Vergleich gegen Linux und Desktop-Soak. Rux ergänzt 164 Kani-Prüfungen, 1.190 Host-Tests, 8 Loom-Szenarien, 4 SPIN-Modelle, nächtliches Miri, LTP 1.139/1.869, 2.706 Fälle und 38 registrierte Divergenzen. Ferrix verwendet Boot-Gates mit Negativkontrollen, Fuzzing und Miri; Asterinas verfügt über OSDK, `ktest` und xfstests.

## 7. Fallstudie: Kavrion und X

Kavrion übernimmt einen angepassten *Framekernel*: einen einzigen Adressraum, `kernel-core` und `arch/x86_64` als TCB, `unsafe` nur dort mit `// SAFETY:` und sicheren APIs sowie begrenzte Schuld in `loader`, Kopien und `init` von `kernel/src`. Der Workspace hat 14 Mitglieder mit zyklenfreiem DAG; Rust 2024 mit Toolchain 1.100.0, ohne externe Crates außer dem vendorisierten `uefi = "=0.42.0"`, ohne `unwrap`/`expect`/`todo!`/`unimplemented!` außerhalb von Tests und mit Grenzen von 600/800 Zeilen.

| Bereich | Implementiert | Schuld oder Grenze |
|---|---|---|
| Speicher | W^X, Direct Map NX, SMEP/SMAP/UMIP/NX, Guard Pages, User-Fehler → `-EFAULT` | KASLR, *Higher-Half* und Härtung der TCB zu verifizieren |
| Zugriff | caps v3, Ambient, Securebits, File Caps, seccomp BPF (inkl. lethal), VFS-Permissions, `openat2` | vollständige ACL/xattr für udev/logind/journald; cgroup-Stats, `SO_PRIORITY`, `RUSAGE_CHILDREN` in der Politur |
| Isolierung | Namespaces mnt/UTS, cgroup2, `O_NOFOLLOW` | PID, User, Netz und IPC, partielles `ptrace`, LSM und starke Sandbox außerhalb des Minimums |
| Hardware | IOMMU/VT-d per BDF in QEMU, validierte Deskriptoren, KBI, Secure Boot/TPM2 in OVMF+swtpm | strikte DMA-Isolierung pro Gerät/Treiber |
| Module | KMA ELF64 `ET_REL` (`.kma.meta`/`.kma.signature`), ohne TLS, Konstruktoren oder W+X; Ed25519, Keyring, Widerruf, Symbole per Hash | Härtung, Formalisierung und Schlüsselrotation; KMA-M0 bis M3 in QEMU |
| Seitenkanäle | außerhalb des MVP | KPTI und Spectre/Meltdown als Grenze deklariert |
| Lieferkette | feste Toolchain, vendorisiertes `uefi`, CSPRNG ChaCha20 (RDRAND/RDSEED), `getrandom` | SBOM, Signaturen und Reproduzierbarkeit in Entwicklung |

KMA wird als `kavrion-module-<Name>` gepackt (TOML, `modules.dep`, Versionsabhängigkeit); `kavrion-kernel-policy` verwendet das Profil `kavrion`, bietet `arch-compat`, warnt vor DKMS oder blockiert es und blockiert Linux-Kernel außer mit `--force`. Die Tests decken systemd 262, NetworkManager, dbus-broker und udev ab, Sandbox mit seccomp/Namespaces/File Caps, TPM und Secure Boot in QEMU, KMA mit manipuliertem Fixture, Parser-Fuzzing und Loom/SPIN/Kani/Miri.

Die Checkliste pro Lieferung verlangt: (1) sichere Kopien, `EFAULT`, keine Paniken oder Lecks; (2) W^X, Guard Pages, COW, Refcounts und Pins; (3) echte caps, seccomp und File Caps, ehrliche Namespaces; (4) validierte Deskriptoren und Tabellen, IOMMU, ohne Vertrauen in Firmware oder Gerät; (5) Structs mit Größen-/Offset-Tests, korrektes `errno`, Fuzzing/LTP/Differenzial; (6) gepinnte Toolchain, SBOM/Signaturen, Geheimnisse außerhalb des Repos.

## 8. Offene Grenzen

Kein Modell eliminiert das Risiko. Der Monolith zahlt eine große TCB; der Microkernel verlagert die Kosten auf IPC und Protokolle; der *Framekernel* hängt von der Solidität seines Frameworks und vom Risiko ab, dass die TCB wächst. Rust eliminiert Klassen von Speicherfehlern in sicherem Code, nicht logische Fehler, Nebenläufigkeits-, DMA- oder Designfehler von `unsafe`; formale Verifikation deckt Modelle und Primitive ab, nicht den gesamten Kernel. IOMMU, Secure Boot, TPM und DMA-Isolierung werden nur auf echter Hardware nachgewiesen; Seitenkanäle und Lieferkette bleiben oft außerhalb des anfänglichen Umfangs.

## Schlussfolgerungen

Die Sicherheit eines Kernels stützt sich auf explizite Grenzen und prüfbare Kontrollen: begrenzte TCB mit auditiertem `unsafe`, Speicherschutz, Zugriffskontrolle am Nutzungspunkt, IOMMU und gemessener Boot sowie Verifikation mit Negativkontrollen. Glaubwürdige Projekte veröffentlichen `unsafe`-Budget, Tests und Grenzen. In Kavrion sind die Basiskontrollen in QEMU getestet; strikte DMA-Isolierung, die restlichen Namespaces, `ptrace`, LSM, Seitenkanäle und die Verifikation von KASLR/TCB bleiben als erklärte Schuld.

---

*Serie «Die Grenze des Kerns»: [Index](../introduccion-y-metodo/) · vorheriger: [Speicher, Prozesse und IPC — Die Grenze des Kerns — IV](../memoria-procesos-e-ipc/) · nächster: [Dateisysteme und VFS — Die Grenze des Kerns — VI](../filesystems-y-vfs/).*
