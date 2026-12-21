---
title: "Muster, Risiken und offene Agenda — Die Grenze des Kerns — XII"
description: "Katalog von Mustern und Antimustern in Kerneln mit Linux-ABI, Risiken und Forschungsagenda, kompaktes Glossar, Lizenzen, Aktualisierungsmethode und Akzeptanzkriterien."
keywords: ["Entwurfsmuster", "Antimuster", "Rust-Kernel", "Linux-ABI", "unsafe", "Framekernel", "IOMMU", "Nebenläufigkeit", "formale Verifikation", "Forschungsagenda", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 12
categories: ["Technologie", "Forschung", "Betriebssysteme", "Muster & Risiken"]
image: "/images/blog/nucleo-frontera-12.webp"
---

# Muster, Risiken und offene Agenda — Die Grenze des Kerns — XII

## Zusammenfassung

Dieser Teil schließt die Serie mit Mustern nach Bereichen, Antimustern und Alternativen, Risiken von Rust-Kerneln mit Linux-ABI, Agenda, Glossar, Lizenzen, Aktualisierung und Kriterien für „gebrauchsfertig“; Kavrion/X ist ein abgegrenzter Fall.

## 1. Muster nach Designbereichen

Muster, destilliert aus Ferrix, Ferrite, Rux, Zinnia, Asterinas, Scarlet, justOS, vibeOS und Kavrion.

### 1.1 TCB und `unsafe`

- **Framekernel mit soliden APIs (Asterinas, Kavrion).** `unsafe` in einem minimalen Framework (OSTD; `kernel-core`/`arch`); einen Rohzeiger anzufordern verrät eine unzureichende API.
- **Budget und mechanisches Gate für `unsafe` (Rux, OchraOS).** `forbid(unsafe_code)` außerhalb einer geprüften Liste, automatisches Gate und `SAFETY:` mit `INV-*`; Rux: 1,16 %.
- **Verifizierte Schichten und eingeschränkter Gerätezugriff (Ferrix).** Rolle pro Datei, MMIO-Allowlist und reine Logik in `src/lib/`.
- **Formale Verifikation und Nebenläufigkeitsmodelle (Rux, Ferrite, SaeOS).** Kani/CBMC für `unsafe` und Refcounts, Loom/SPIN für Nebenläufigkeit; Fokus auf futex.

### 1.2 Objekte und ABI

- **Handles mit Rechten (vibeOS, Ferrix, Scarlet).** Handle pro Prozess; `fork`/`exec` delegieren ohne Eskalation; `Job` beendet Gruppen. Kavrion: POSIX-fds und KMA/DMA-Rechte.
- **Typisierte UAPI und explizites Dispatching (Ferrite, Scarlet, Rux).** Structs in `uapi`, einzige Umwandlung von `errno`, `#[repr(C)]` mit Tests und C-Grenze.
- **Divergenzregister (Rux).** Jede bewusste Abweichung von Linux speichert Grund, Auswirkung, Tests und Datum.

### 1.3 Nebenläufigkeit und Planung

- **Invarianten in Typen (Rux).** Lock-Schlüssel mit ungültiger Verschachtelung kompilieren nicht, typisierte Timer und per-CPU nur mit `with(f)`.
- **Async im Kernel (Moss).** Blockierende Syscalls als `async fn`; `.await` verhindert das Halten von Spinlocks und `.interruptable()` bedient Signale.
- **Scheduling-Domänen (Ferrix).** Throughput (EEVDF), SoftRt (FIFO/RR) und HardRt (EDF+CBS mit Admission); Wechsel in Quieszenz.
- **Run Queues pro CPU gegenüber globaler Queue.** Rux: globale Queue mit fünf Klassen; Ferrite und vibeOS: Run Queues pro CPU mit Stealing; Latenz messen.
- **Completions und Ressourcen (Kavrion).** Ausstehend pro logischer Ressource (Gruppenleader); Änderungen an `pending` erfordern Regression von Poll/Epoll und Signalen.

### 1.4 Speicher und VFS

- **Einheitliches VMO (Ferrix, vibeOS).** Ein Objekt für Anonymes, Page Cache, `shm` und DMA; `AddressSpace` mappt VMAs über VMOs; der Blocktreiber füllt dieses VMO.
- **Leichter Path Walk und dcache (Rux, Kavrion).** Rux: typisierte Reklamationen pro CPU und negatives dentry; Kavrion: `dir_cache` LRU mit Invalidierung und `Weak`-Inodes.
- **Reclaim und Writeback.** Globale LRU mit Bypass für große Reads, Dirty-Watermark, DMA-/mmap-Pins und tmpfs mit Writeback in `msync`.
- **FS-Tests.** Host: Parser und Checksums; Gast: POSIX, xattrs/ACL, Mounts und Overlay; Chaos: Power-Cut mit `e2fsck`/`btrfs check`; Asterinas und Rux: xfstests.

### 1.5 Treiber

- **Treiber im Userspace mit IOMMU (Ferrix, Redox, qunix).** Kernel enumeriert Busse; `devmgr` startet den isolierten Treiber mit gemeinsamen Ringen, IOMMU und Neustart.
- **Module mit eigener ABI (Kavrion KMA, Zinnia).** ELF `ET_REL`, ohne Konstruktoren und TLS, Metadaten, Signatur, versionierte Symbole; Kavrion: Crates und KMA.
- **Typisiertes Gerätemodell (Asterinas).** `Driver<B>`, `ClassDevice<C>` und `Attr<D>` verknüpfen Bus, Klasse und sysfs-Attribut; einzige Registrierung und ohne Downcasts.
- **Hardware-Sicherheit (Ferrite).** PCI-Blocklist, Schreiben auf Blockgeräte deaktiviert bis zur GPT-Prüfung, administrative Allowlist und geordnetes Herunterfahren bei Panik.

### 1.6 Start und Distribution

- **Verifizierbarer Start und Fallback (Ferrix, justOS, Kavrion).** Checksums oder Signaturen vor dem Ändern von `default` prüfen, vorherigen Eintrag bewahren und Rollback testen; justOS A/B; Kavrion KBI.
- **Minimales initramfs und echtes Rootfs.** Wurzel mounten und init ausführen; Treiber eingebettet oder in initrd; Pseudo-Dateisysteme mounten; `argv` mit NUL.
- **Native Distribution mit Standardpaketen.** Kavrion (xpm, Richtlinie, xinstall, Online-ISO), Ferrite (Arch-PKGBUILDs), Ferrix (Userland und Debian); reduziert Portierung.
- **Marke und Kompatibilität getrennt.** `SYSNAME=Linux` kann für glibc/systemd verlangt werden; die sichtbare Marke ist X + Kavrion, ohne „Linux“ in Login, MOTD oder GRUB.

### 1.7 Verifikation und Lieferung

- **Evidenz pro Aussage und Negativkontrollen.** Test und Log pro kritischer Funktion; die Negativkontrolle muss den Test scheitern lassen; ohne Befehl, Umgebung, Timeout und Log keine Evidenz.
- **Differenzielle ABI (Ferrite, Lynux, OchraOS).** Dieselbe Binärdatei auf Linux-Host und Gast, Vergleich von Ausgabe, `errno` und Effekten; jede Divergenz bleibt als Fall.
- **Gast-Suite mit LTP und xfstests.** Rux (2.706 Fälle; LTP 1.139/1.869), Asterinas (xfstests für FS und Overlay); Kavrion: Smokes, ohne differenzielle Suite.
- **Leistungs-Gates und Soak.** Baselines und Bänder (Scheduler, FS, IRQ, IPC), Soak über Stunden mit mehreren CPUs und null Paniken; Regressionen >10 % blockieren Release.
- **Operative Dokumentation und ehrliche Grenzen.** README, Technik, Struktur und Status pro Repository, Log pro Aussage und sichtbares „nicht fertig“.

## 2. Übersichtsmatrix

| Bereich | Muster und Referenzen | Lehre |
|---|---|---|
| TCB und `unsafe` | Framekernel, Gate, Schichten, Modelle (Asterinas, Rux) | APIs und Gates |
| Objekte und ABI | Handles, typisierte UAPI, Divergenzen (Ferrix, Rux) | Vertrag und Rückverfolgbarkeit |
| Nebenläufigkeit | Invarianten, Async, Domänen, Run Queues (Rux, Moss) | Gemessene Politik |
| Speicher und VFS | VMO, Path Walk, dcache, Reclaim (Ferrix, Kavrion) | Kohärenz und Invalidierung |
| Treiber | Userspace + IOMMU, Module, typisiertes Gerät (Ferrix, Asterinas) | Isolierung und Lebenszyklus |
| Start und Distribution | Fallback, minimales initramfs, Pakete, Marke (Kavrion, Ferrite) | Rollback und Identität |
| Verifikation und Lieferung | Evidenz, Negativkontrolle, differenzielle ABI, LTP/xfstests (Ferrix, Rux) | Umgebung und Grenzen |

## 3. Antimuster

### 3.1 Architektur

| Antimuster | Warum es scheitert; Alternative |
|---|---|
| Aufgeblähte TCB aus Bequemlichkeit | Treiber oder Dienste in `unsafe`; sichere API oder Dienst nach außen |
| Mikrokernel ohne IPC-Budget | Ohne Ringe oder schnellen Pfad; zuerst schnelles IPC entwerfen |
| Monolith ohne Grenzen | `unsafe` und globale Zeiger; mit Gates eingrenzen |
| Linux-KABI „für später“ | `.ko`/DKMS verlangt LinuxKPI; ablehnen; eigene ABI (KMA) |
| An den Desktop gekoppelter Kernel | Hyprland-/wlroots-Code; generische Schnittstellen; Compositor im Userspace |

### 3.2 ABI und Semantik

| Antimuster | Warum es scheitert; Alternative |
|---|---|
| Falscher Erfolg oder stilles `ENOSYS` | Täuscht Userspace und korrumpiert; klassifiziertes `-ENOSYS` oder implementieren |
| Flags ignorieren | `O_CLOEXEC`, `O_NONBLOCK`, `SA_RESTART`, `CLONE_*`, `SO_*`, `RESOLVE_*`, `EPOLLET`/`EPOLLONESHOT` ändern die Semantik; implementieren und testen |
| `uname` oder Version fälschen | Verdeckt systemd-Taint; Warnung `old-kernel` dokumentieren |
| fd mit Objekt verwechseln | `dup`/`SCM_RIGHTS` teilen Zustand; Objekt teilen, nicht kopieren |
| Exaktes `errno` ignorieren | `EINTR`, `EAGAIN`, `ENOTTY`, `EEXIST`, `EINVAL` sind Vertrag; respektieren und testen |
| Divergenzen nicht registrieren | Sie kehren als Bugs zurück; Register mit Grund, Auswirkung, Tests und Datum |

### 3.3 Speicher und Nebenläufigkeit

| Antimuster | Warum es scheitert; Alternative |
|---|---|
| Paniken wegen OOM (`unwrap`/`expect`) | Ein Fehler stürzt das System ab; fallible Allokation |
| Locks beim Schlafen oder in `.await` | Deadlocks; Sync/Async-Disziplin |
| Cache-Invalidierung ignorieren | Intermittierende Fehler; bei jeder Mutation invalidieren |
| Große Objekte auf dem Stack | Zinnia: ≥28 KiB, 128 KiB Debug; `Box`, Arenen oder In-Place-Konstruktoren |
| UP als SMP getarnt | Run Queues, Migration, IPIs und TLB-Shootdown fehlen; echtes SMP mit 4/8 CPUs und Soak |
| DMA vertrauen | Defekter Treiber korrumpiert Speicher; IOMMU und validierte Deskriptoren |

### 3.4 Engineering-Prozess

| Antimuster | Warum es scheitert; Alternative |
|---|---|
| Unfehlbare Tests | Ohne Negativkontrolle prüfen sie nichts; brechen und fehlschlagen sehen |
| „Grün“ ohne Umgebung | Nicht reproduzierbar; Release, KVM/TCG, CPUs, RAM, Timeout und Log erfassen |
| Ohne Messung optimieren | Kernel <10 % des Starts; FS und systemd wiegen schwer; Phasen mit gleicher Hardware und demselben Rootfs messen |
| Ohne Lizenz kopieren | GPL-2.0-only, AGPL oder ohne Lizenz; Ideen ja; Code nur kompatibel |
| Schlagzeilen vertrauen | Zahlen ohne Tests, Releases oder Logs; Primäreveidenz und Grenzen |
| Sprache aus Mode wechseln | Zinnia wegen gemeinsamer Module und nightly; Kavrion nutzt stabile Toolchain und KMA; eigene Restriktionen bewerten |
| Nachrüsten von Namespaces/Globalem | Globale Tabellen ohne Plan kosten Jahre später; Namespaces von Anfang an |

## 4. Risiken und offene Agenda

### 4.1 Allgemeine Risiken von Rust-Kerneln mit Linux-ABI

| Risiko | Beobachtung | Arbeitsrichtung |
|---|---|---|
| Physische Hardware | Fast alles in QEMU/OVMF | Matrix Intel/AMD, NVMe, xHCI, NIC, ACPI |
| Beschleunigte GPU | llvmpipe und virtio-gpu 2D dominieren | Atomares DRM, GBM, dma-buf/PRIME; ohne echte GPU im MVP |
| IOMMU/DMA streng | IOMMU pro BDF; Ring 3 von Ferrix verlangt VT-d/SMMUv3 | Domänen pro Gerät, validierte Deskriptoren, MMIO-Allowlist |
| SMP | Run Queues, Migration, IPIs, TLB-Shootdown, Lockdep; Ferrite 24 CPUs | 4/8 CPUs, Aufwachlatenz, Soak |
| Haltbarkeit/LUKS | ext4 ohne Journal; Ferrite JBD2; Ferrix btrfs mit Replay | JBD2 oder Recovery, Power-Cut, LUKS/btrfs entscheiden |
| ABI-Konformität | LTP/xfstests unvollständig; Divergenzen nicht registriert | Differenzielle Suite, lokale LTP/xfstests, Register |
| Live-Medium | Hängt von einem anderen Kernel ab (squashfs/ISO9660) | Eigene Formate oder alternatives Rootfs im initramfs |
| Lieferkette | Ohne Schlüssel, reproduzierbare Signatur, Secure Boot oder SBOM | Schlüsselrichtlinie, reproduzierbare Builds, SBOM |
| Formale Verifikation | Den ganzen Kernel zu beweisen ist nicht machbar | Kani/CBMC, Loom/SPIN, Miri, Fuzzing, `unsafe`-Budget |
| Dauerleistung | Ein schneller Start beweist keine Stabilität | Baselines, Regressionswächter, Soak |

### 4.2 Fallstudie: Ausstehendes und Risiken von Kavrion und X

Schnitt 2026-12-20: Kavrion/X zeigt die Lücke zwischen MVP und realem Einsatz. Die Online-E2E (`core`, `core` + `cowsay`) und der UEFI/GRUB-Start des ISO sind verifiziert; es fehlt `xinstall` interaktiv in einer echten VM. Der Live-Kernel von Arch gibt „Linux version…“ und `7.3.9-arch1-1` aus: Markenschuld.

| Front | Status | Nächster Schritt |
|---|---|---|
| Interaktiver Installer | Automatische E2E; manueller Ablauf nicht abgeschlossen | Reproduzieren, korrigieren und bis zum Login validieren |
| Marke ohne „Linux“ | ABI kann `SYSNAME=Linux` verlangen; geerbte Strings | GRUB, Konsole, `uname`, `os-release`, Login inventarisieren |
| Validierung full/Desktop | Letzte `full` + Hyprland im vorherigen Build | E2E auf ISO 2026-12-20 oder später; echtes Wayland, grafischer Start |
| Physische Hardware | Fast alles in QEMU/OVMF | Minimale Intel/AMD-Matrix und Peripherie |
| GPU/Wayland Produktion | llvmpipe, virtio-gpu 2D; ohne Render Node/GBM/PRIME | Atomares DRM, dma-buf/PRIME, syncobj |
| Persistenz/Recovery | ext4 ohne Journal; ohne LUKS/btrfs; Rollback getestet | JBD2 oder Recovery; Power-Cut mit `e2fsck` |
| Nebenläufigkeit/Skalierung | Fokus UP; SMP ausstehend; IOMMU pro BDF | Run Queues, Migration, IPIs, TLB-Shootdown, IOMMU-Domänen |
| ABI/Konformität | Ohne differenzielle Suite oder lokale LTP/xfstests | Differenzielle Suite, LTP/xfstests, `ENOSYS`-Register |
| Produktionskette | Ohne Schlüssel, reproduzierbare Signatur, Secure Boot oder SBOM | Schlüsselrichtlinie, reproduzierbares Release, SBOM |

Phasen: unmittelbar (Installer, Marke, E2E `full`, ISO mit Hash); Robustheit (ABI-Suite, Power-Cut, SMP/Soak, IOMMU, TCB, Gates); Plattform (Hardware, GPU, eigener Live-Kernel, Signaturen, Self-Hosting `rustc`/`cargo`/QEMU).

### 4.3 Offene Forschungsfragen

- Linux-Kernel außerhalb des Live-Mediums ohne squashfs/ISO9660.
- Atomares DRM/KMS, GBM und minimales PRIME.
- Kleine TCB mit Treibern, KMA und Namespaces.
- Fairer SMP-Scheduler mit niedriger Latenz.
- Lokale ABI-Suite: LTP, xfstests oder Differenzialtests.
- Fairer Vergleich mit Linux auf demselben Rootfs.
- Datengarantie für MVP und Release.
- Marke X/Kavrion getrennt von ABI-Strings.

### 4.4 Akzeptanzkriterien für „gebrauchsfertig“

1. Vollständige interaktive Installation und Start des installierten Systems.
2. Sichtbare Marke X + Kavrion, ohne „Linux“/„Arch“.
3. Netzwerk, Wayland-Software und Arch/AUR funktionsfähig.
4. Kernel-/KBI-Rollback mit Fallback.
5. Dokumentierter Stromausfall ohne Korruption.
6. Grüne, reproduzierbare Suite mit Evidenz und Grenzen.
7. Physische Hardware in der vereinbarten minimalen Matrix.
8. Release: Schlüssel, Signaturen, Reproduzierbarkeit, SBOM.

## 5. Kompaktes Glossar

| Begriff | Definition |
|---|---|
| ABI | Binärer Vertrag: Syscalls, Layouts, `errno`, Flags. |
| dcache | Cache von Dentries für Pfade. |
| DRM/KMS/GEM | Grafik, Modi und GPU-Buffer. |
| dma-buf/PRIME | Zwischen Geräten geteilte Buffer. |
| EEVDF | Faires Scheduling über virtuelle Fristen. |
| ENOSYS | Fehler einer nicht implementierten Syscall. |
| framekernel | Monolith mit TCB-Framework für `unsafe`. |
| futex | Warten/Aufwecken im gemeinsamen Speicher. |
| Handle/Rechte | Opake Referenz mit Berechtigungen pro Nutzung. |
| IOMMU/VT-d | Isolierung des DMA von Geräten. |
| initramfs | Anfangs-FS, das die Wurzel mountet. |
| KABI | Interne Linux-ABI für `.ko`. |
| KBI | EFI-Image von Kavrion mit initramfs. |
| KMA | Module ABI: signiertes und versioniertes `.kmod`. |
| LTP | Linux Test Project zur Konformität. |
| memfd | Anonyme Datei im Speicher mit Siegeln. |
| Page Cache | Cache der Dateiseiten. |
| Run Queue | Warteschlange bereiter Aufgaben. |
| SMP | Mehrere CPUs mit gemeinsamem Speicher. |
| TCB | Code, dessen Korrektheit die Sicherheit trägt. |
| VFS | Gemeinsame Schicht für Dateien, Inodes und Mounts. |
| VMO | Einheitlicher Speicher: anonym, shm, Page Cache, DMA. |
| W^X | Seite weder gleichzeitig beschreibbar noch ausführbar. |
| xfstests | Referenzsuite für Dateisysteme. |
| xpm/xpkg/xpm-aur | Manager, Builder und AUR-Helfer. |

## 6. Lizenzen und Wiederverwendungskonventionen

Snapshot 2026-12-18. Lizenzen gemäß Metadaten; `LICENSE`, `NOTICE` und Kompatibilität mit GPL-3.0-or-later/kommerziell von Kavrion prüfen. Keine Rechtsberatung.

| Lizenz | Praktische Kompatibilität | Vorsichtsmaßnahmen |
|---|---|---|
| MIT/BSD/Apache-2.0 | Attribution und Hinweise; Apache ergänzt Patente | Copyright und `NOTICE` bewahren |
| MPL-2.0 | Copyleft pro Datei | Hinweise in geänderten Dateien |
| GPL-2.0-only | Inkompatibel mit GPL-3.0-only | Neu implementieren; rechtliche Prüfung |
| AGPL-3.0-only | Starkes Copyleft auch im Netz | Nur Ideen ohne rechtliche Prüfung |
| Ohne Lizenz | Nicht wiederverwendbar | Nur lesen; Ideen, niemals Code |

Repositories: Ferrix (https://github.com/ferrix-os/ferrix), Ferrite (https://github.com/lxe/ferrite), Rux (https://github.com/topkernel/Rux), Zinnia (https://github.com/zinnia-os/zinnia), Asterinas (https://github.com/asterinas/asterinas), Scarlet (https://github.com/petitstrawberry/Scarlet) und justOS (https://github.com/justapps-it/justOS). Externe Zahlen sind selbst deklariert.

## 7. So aktualisiert man das Kompendium

Quellen A (Code, Dokumentation, Messungen), B (öffentliche Repositories), C (Entdeckung); Evidenz E1 (lokales Log) bis E5 (Gerücht). Eine verifizierte Aussage verlangt reproduzierbares Verfahren, datierte Umgebung, einen Test, der beim Brechen der Funktion fehlschlägt, und schriftliche Grenzen. Aktualisieren: Änderung erkennen, Themendokument korrigieren, Zahlen mit Datum und Befehl aktualisieren, Status in Risiken und Fragen widerspiegeln, Links und Index prüfen und Quellen mit URL/Datum erfassen.

## 8. Schlussfolgerungen

Der Katalog zeigt Konvergenzen: Eine kleine TCB wird durch sichere APIs und mechanische Gates getragen; die ABI verlangt differenzielle Evidenz und ein Divergenzregister; Nebenläufigkeit verbessert sich mit Invarianten in Typen und Messung auf realen Lasten; Speicher und VFS hängen von Kohärenz und Invalidierung ab; und isolierte Treiber, umkehrbarer Start und Leistungs-Gates sind Reifegradsanforderungen. Die Antimuster bündeln die Schuld: aufgeblähte TCB, falscher Erfolg, ignorierte Flags, OOM-Paniken und gehaltene Locks.

In Kavrion/X ersetzen E2E nicht den interaktiven Installer, der Live-Kernel führt fremde Marke ein, das fehlende Journal begrenzt die Haltbarkeit, und ABI-Konformität sowie Release-Sicherheit stehen noch aus. Kein verglichenes Projekt vereint kleine TCB, beschleunigtes Wayland, Standardpakete und reproduzierbare Validierung. Einschränkungen: datierter Snapshot, ohne neue Kampagnen und mit unterschiedlichen Kriterien. Zukünftige Arbeit: physische Hardware, GPU, strenge IOMMU, SMP, Haltbarkeit und Reproduzierbarkeit mit fehlbaren Tests, Vergleich mit Linux und veröffentlichte Grenzen.

---

*Serie «Die Grenze des Kerns»: [Index](../introduccion-y-metodo/) · vorheriger: [Stand der Technik: Rust-Kernel — Die Grenze des Kerns — XI](../estado-del-arte-kernels-rust/).*

**Teile der Serie**

1. [Kernel-Design: Analyseframework und Methode — Die Grenze des Kerns — I](../introduccion-y-metodo/) — Was ein Kernel ist, welche Probleme er löst, mit welchen Kriterien er bewertet wird und wie recherchiert wurde; Umfang und Methode der Serie.
2. [Organisationsmodelle und Vertrauensgrenze — Die Grenze des Kerns — II](../modelos-de-kernel-y-frontera-de-confianza/) — Vergleich von Organisationsmodellen, vertrauenswürdiger Kern, Handles und Rechte sowie Trade-offs zwischen Leistung, Isolierung und Verifizierbarkeit.
3. [ABI, Syscalls und Kompatibilität — Die Grenze des Kerns — III](../abi-syscalls-y-compatibilidad/) — Was die Userspace-ABI ist, wie der Linux-x86_64-Vertrag implementiert wird, Stufen L0–L6, ehrliches ENOSYS und Kompatibilitätsprüfung.
4. [Speicher, Prozesse und IPC — Die Grenze des Kerns — IV](../memoria-procesos-e-ipc/) — Physischer und virtueller Speicher, Page Cache, Prozesse und Threads, Signale, Planung, IPC und Isolierungsmechanismen.
5. [Sicherheit und Isolierung — Die Grenze des Kerns — V](../seguridad-y-aislamiento/) — Bedrohungsmodell, TCB und unsafe, Speicherschutz, Zugriffskontrolle, IOMMU und Verifikationsmethoden.
6. [Dateisysteme und VFS — Die Grenze des Kerns — VI](../filesystems-y-vfs/) — VFS, Pfadauflösung und Mounts, ext4, tmpfs, overlay, Konsistenz, Page Cache, Berechtigungen und Benachrichtigungen.
7. [Netzwerk, Treiber und Hardware — Die Grenze des Kerns — VII](../red-drivers-y-hardware/) — Netzwerk-Stack und TCP/IP, DHCP und netlink, Treibermodelle, KMA-Module, IOMMU/DMA und Hardwaretests.
8. [Grafik und Wayland-Sitzung — Die Grenze des Kerns — VIII](../graficos-y-wayland/) — DRM/KMS, GEM, evdev, Mesa llvmpipe, Wayland-Sitzung, Desktop-Anforderungen und Vergleich zwischen Kerneln.
9. [Boot, Paketierung und Lebenszyklus — Die Grenze des Kerns — IX](../arranque-empaquetado-e-instalacion/) — UEFI, initramfs, Image-Formate, Paketierung, Installer, Online-ISO, Aktualisierung und Lebenszyklus.
10. [Größen, Leistung und Validierung — Die Grenze des Kerns — X](../tamanos-rendimiento-y-validacion/) — Messung von Größen, Start und Leistung; Testpyramide, differenzielle ABI, Fuzzing und Reproduzierbarkeit.
11. [Stand der Technik: Rust-Kernel — Die Grenze des Kerns — XI](../estado-del-arte-kernels-rust/) — Ferrix, Ferrite, Rux, Zinnia, Asterinas, Scarlet, justOS und andere: Vergleich, Lehren und Lücken für die Ausführung von Desktops.
12. [Muster, Risiken und offene Agenda — Die Grenze des Kerns — XII](../patrones-riesgos-y-agenda/) — Muster und Antimuster, offene Risiken, Forschungsagenda, Glossar, Lizenzen und Schlussfolgerungen.
