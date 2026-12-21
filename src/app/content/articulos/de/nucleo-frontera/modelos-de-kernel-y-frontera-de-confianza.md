---
title: "Organisationsmodelle und Vertrauensgrenze — Die Grenze des Kerns — II"
description: "Vergleichende Studie von Kernelmodellen — monolithisch, Mikrokernel, Framekernel, Unikernel, hybrid und Userspace —, der Vertrauensgrenze, Handles mit Rechten, Objektmodell und Trade-offs."
keywords: ["Kernel-Design", "Framekernel", "Mikrokernel", "vertrauenswürdiger Kern", "unsafe-Budget", "Handles und Rechte", "Objektmodell", "Userspace-ABI", "Kavrion", "Asterinas", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 2
categories: ["Technologie", "Forschung", "Betriebssysteme", "Kernel-Design"]
image: "/images/blog/nucleo-frontera-2.webp"
---

# Organisationsmodelle und Vertrauensgrenze — Die Grenze des Kerns — II

## Zusammenfassung

Dieser Teil vergleicht die Organisationsmodelle — monolithisch, Mikrokernel, Framekernel, Unikernel, hybrid/Multi-ABI und Userspace-Kernel — und die Vertrauensgrenze, die jedes festschreibt. Ausführlich behandelt werden der Framekernel und seine Bedingungen, die Trennung zwischen Userspace-ABI und KABI, die TCB und das `unsafe`-Budget, Handles mit Rechten, das Objektmodell und die Trade-offs zwischen Leistung, Isolierung und Verifizierbarkeit. Externe Daten: Snapshot 2026-12-18; Kavrion: Stand 2026-12-20.

## 1. Organisationsmodelle

Die Modelle beschreiben, wo die Dienste leben und wo die Privilegien liegen; sie sind keine reinen Typen, ordnen aber die Fragen zu Isolierung, Leistung und TCB.

| Modell | Organisation | Vorteile | Kosten | Beispiele |
|---|---|---|---|---|
| Monolithisch | Dienste und Treiber mit gemeinsamem Adressraum und gemeinsamen Privilegien | Direkte Aufrufe, Leistung, einfacher Start | Große TCB; ein fehlerhafter Treiber betrifft alles | Linux, BSD, Ferrite, Rux |
| Mikrokernel | Nur IPC, Planung und Speicher im Kernel; Treiber und FS im Userspace | Isolierung und Neustart von Diensten | IPC-Kosten, Kontextwechsel, Protokolle | seL4, Redox, QNX |
| Framekernel | Ein Adressraum; ein Framework (TCB) kapselt `unsafe`; Dienste in sicherem Rust | Leistung nahe am Monolithischen, kleine TCB, sichere APIs | Disziplin bei APIs und Abhängigkeiten; Risiko wachsender TCB | Asterinas, Kavrion |
| Unikernel | Kernel und Anwendung in einem einzigen Image | Minimaler Umfang und minimale Oberfläche | Führt keinen allgemeinen Userspace und keine Desktops aus | MirageOS, spezialisierte Apps |
| Hybrid / Multi-ABI | Gemeinsamer Kern mit Persönlichkeiten für mehrere ABIs | Wiederverwendung von Objekten zwischen ABIs | Übersetzung und Tests vervielfacht | Scarlet, Windows NT, Kompatibilitätsschichten |
| Userspace-Kernel | Die Kompatibilitätsschicht läuft auf einem anderen Kernel | Isolierung und Portabilität | Abhängigkeit vom Host; begrenzte Leistung und Hardware | gVisor, WSL1, FTL |

In der Vergleichsübersicht sind Ferrite und Rux monolithisch in Rust; Ferrix verlagert Treiber in Ring 3 mit IOMMU; Asterinas und Kavrion sind Framekernel; Zinnia ist modular mit ELF-Treibern; Scarlet ist Multi-ABI mit gemeinsamen Objekten; justOS ist monolithisch mit eigenen FS und GUI; Redox ist Mikrokernel; FTL trennt die Linux-Schicht in den Userspace. Die Familie bestimmt für sich allein weder Isolierung noch Verifizierbarkeit.

## 2. Framekernel: minimales Framework und sichere Dienste

Der Framekernel sucht das Gleichgewicht zwischen monolithisch und Mikrokernel: Ein einziger Adressraum vermeidet IPC-Kosten auf heißen Pfaden — Syscalls, Seitenfehler, Netzwerk, VFS —, und ein Framework konzentriert die intrinsisch unsicheren Operationen, die die TCB bilden: Seitentabellen, CPU-Ein- und -Austritt, Kontextwechsel, Interrupts, MMIO, DMA, Synchronisation auf niedriger Ebene sowie Kopien von und zum Benutzer. Die Dienste (VFS, Treiber, Netzwerk, Planung) nutzen sicheres Rust auf den APIs des Frameworks.

Er hängt von vier Bedingungen ab: Solidität (die sicheren APIs dürfen kein undefiniertes Verhalten aus sicherem Code erlauben), Ausdrucksstärke (sie müssen für reale Treiber und Dienste ausreichen, ohne das Framework zu verlassen), Minimalismus (nichts in der TCB, was außerhalb leben kann) und Effizienz (ohne unnötige Kopien oder Indirektionen). Das Hauptrisiko ist das Wachstum der TCB aus Bequemlichkeit oder durch Durchsickern interner Typen; kontrolliert wird es mit Allowlists, `#![forbid(unsafe_code)]`, `// SAFETY:`-Verträgen und formaler Verifikation. Wenn ein Dienst einen Rohzeiger oder `unsafe` braucht, ist das Framework nicht ausdrucksstark genug oder der Dienst ist falsch platziert.

Asterinas ist die öffentliche Referenz: Sein Framework OSTD konzentriert den `unsafe`-Anteil und liegt bei etwa 14 % des Codes (ATC'25-Artikel im Snapshot erfasst), mit Diensten und Treibern in sicherem Rust, mehr als 240 Syscalls, vier Architekturen, 250k+ Zeilen und den Werkzeugen OSDK/ktest.

## 3. Userspace-ABI, KABI und Kompatibilitätsstrategien

Die Userspace-ABI ist der Vertrag zur Ausführung von Binärdateien: Syscall-Nummern, Aufrufkonvention, Strukturen, `errno`, Flags, ioctls, `/proc`, `/sys`, netlink, ELF, Signale und futex. Die interne KABI von Linux — Strukturen, exportierte Symbole und `.ko`-Module — ist instabil und sollte nicht emuliert werden. Ein Kernel kann diese ABI ohne Linux-Code neu implementieren, und sie wird durch die Ausführung realer Programme überprüft: glibc, systemd, NetworkManager, Mesa und Compositor.

| Strategie | Mechanismus | Beispiele | Risiko |
|---|---|---|---|
| Direkte Reimplementierung von Syscalls | Native Linux-Schnittstelle auf eigenen Objekten | Kavrion, Ferrite, Rux, Asterinas | Breite Oberfläche; Semantik mit Feinheiten |
| Übersetzung in native Objekte | Jeder Linux-Syscall wird in eigene Primitive übersetzt | justOS, Scarlet | Doppeltes mentales Modell; Flags und Fehler |
| Persönlichkeitsschicht | Vom Kernel getrenntes ABI-Modul | Scarlet (`abi-*`) | Mehr Tests pro ABI; Grenzen zwischen Schichten |
| ABI als generierte Spezifikation | Aus Linux-Headern oder -Quellen abgeleitete Tabellen und differenzielle Tests | rukernel (Design) | Abhängigkeit von der Quelle; unvollständige Verifikation |
| Eigene Libc und Portierungen | Eigener Userland | Ferrix (`ferrousli`), Redox (`relibc`) | Führt bestehende Binärdateien nicht ohne weitere Arbeit aus |

Die Fehlerpolitik ist Teil des Vertrags: `-ENOSYS` für Nicht-Implementiertes, niemals ein falscher Erfolg; ein korrekter Stub hat ausreichende und geprüfte Semantik, und eine gefährliche Annäherung liefert plausible Werte ohne reales Verhalten. Jede bewusste Abweichung von Linux wird mit Grund, Auswirkung, betroffenen Tests und Datum erfasst. `uname` und die Version werden nicht gefälscht, um Userspace-Prüfungen zu beschwichtigen; wenn eine eine Version verlangt, wird die Ausnahme dokumentiert. Das Laden von `.ko` oder DKMS über ein LinuxKPI ist das Antimuster der KABI „für später“. Multi-ABI impliziert keine KABI: Scarlet teilt Objekte zwischen nativer ABI, partiellem Linux, Android und xv6 mit Persönlichkeitsschichten.

## 4. Vertrauenswürdiger Kern und unsafe-Budget

Die TCB darf nur das für die Sicherheit Unverzichtbare enthalten: Seitentabellen und TLB; Kontextwechsel sowie Eintritt und Austritt von Interrupts; Synchronisation auf niedriger Ebene (Spinlocks, atomare Operationen, Barrieren); MMIO und DMA; Kopien von und zum Benutzer mit Validierung; Laden von Modulen und Signaturprüfung; früher Start und Übergang zu `init`. VFS, Netzwerk, Protokolltreiber, Planungspolitik, Syscalls und Sicherheit auf hoher Ebene können und sollten draußen bleiben. Der Framekernel macht diese Aufteilung operativ.

Das `unsafe`-Budget wird mit Mechanismen nachgewiesen: `#![forbid(unsafe_code)]` außerhalb einer geprüften Liste, Maschinenschranken, die fehlschlagen, wenn `unsafe` anderswo auftaucht, Messung der `unsafe`-Zeilen an der Gesamtzahl und `// SAFETY:`-Verträge. Die kulturelle Disziplin braucht mechanische Schranken, um nicht zu erodieren. Rux gibt 4.427 `unsafe`-Zeilen von 382.803 an (1,16 %), in 21 geprüften Dateien, 412 Dateien mit `#![forbid(unsafe_code)]`, 164 Kani-Tests, Loom/SPIN-Modelle, nächtliches Miri und 38 registrierte Abweichungen. Ferrix weist Dateien Ringen und Rollen zu, verbietet `#[path]` und `#[cfg(target_arch)]` außerhalb von `arch/`, begrenzt MMIO mit Allowlist und verschiebt reine Logik nach `src/lib/` für Fuzz, Miri und Loom. Ferrite kombiniert neun Suites (differenzielle ABI, Audio, Netzwerk, ext4/JBD2, USB, CUDA, SMP-Lockdep, Parser, Loom/Kani) in ~60k Zeilen `#![no_std]`-Kernel x86_64, UEFI-Loader und vDSO. Asterinas platziert ~14 % des Codes in OSTD; vibeOS hält 739 KiB Kernel und 10,8 MiB Image ohne Drittanbieter-Crates.

Die formale Verifikation wird dort priorisiert, wo ein Fehler katastrophal und schwer reproduzierbar ist: futex, Mutex mit Prioritätsvererbung, Seitentabellen, Timer und Allokatoren, nicht der ganze Kernel. Die Evidenz deckt auch beobachtbares Verhalten ab: differenzielle ABI, Gast-Suites, Negativkontrollen und Soak. Zinnia warnt, dass weniger `unsafe` nicht gleich Sicherheit bedeutet: Synchronisation, Scheduler, virtueller Speicher und DMA bleiben heikel; sein Übergang zu C23 (2026-10-21) dokumentierte zudem die Reibung von Cargo und rustc mit gemeinsamen Modulen und benutzerdefinierten Targets.

## 5. Handles, Rechte und Objektmodell

Das Objektmodell vom Typ Handle mit Rechten ersetzt globale Zeiger durch begrenzte und prüfbare Referenzen. Jedes Objekt wird über ein Handle referenziert, das in einer Tabelle pro Prozess validiert wird; jede Operation prüft die Rechte bei der Nutzung; `fork` und `exec` definieren, was geteilt und was geschlossen wird; Rechte werden delegiert, nicht eskaliert.

| Objekt | Inhalt | Typische Rechte |
|---|---|---|
| `Process` | Adressraum, Handles, Credentials | `SIGNAL`, `WAIT`, `VM`, `SPAWN` |
| `Thread` | Kontext, Stack, TLS | `SIGNAL`, `JOIN` |
| `VmObject` | Seiten, Mapping-Flags | `READ`, `WRITE`, `EXEC`, `MAP` |
| `Channel` | Nachrichtenwarteschlange und Handles | `SEND`, `RECV`, `CLOSE` |
| `File` | Inode, Offset, Flags | `READ`, `WRITE`, `SEEK`, `IOCTL` |
| `Socket` | Protokoll, Warteschlangen | `CONNECT`, `BIND`, `SEND`, `RECV` |
| `Device` | Bus, Ressourcen, IRQ | `MMIO`, `DMA`, `IRQ` |
| `Secret` | Schlüssel oder Speicher | `USE`, `ROTATE` |

Ferrix definiert neun native Objekte (`Vmo`, `AddressSpace`, `Channel`, `Port`, `Interrupt`, `IoMapping`, `Task`, `Process`, `Job`) für Treiber in Ring 3: `devmgr` startet den Treiber in einem Prozess mit `IoMapping` pro BAR, `Interrupt` an `Port` gebunden, `Vmo` für DMA mit IOMMU-Domäne und `Channel` zum Kernel; der Datenpfad verwendet Deskriptorringe in einem geteilten `Vmo` und ein Glockentor (doorbell), und ein `Job` erlaubt das Töten und Neustarten eines hängenden Treibers. IOMMU ist in diesem Modell nicht optional. Scarlet verwendet Handles mit Rechten und gemeinsame Objekte zwischen Persönlichkeiten; vibeOS Handles mit Rechten und eigenen Compositor; Ferrite und Rux POSIX-Deskriptoren; Zinnia POSIX-fds mit ELF-Modulen; justOS eigene fds.

An der ABI-Grenze typisieren Ferrite, Scarlet und Rux die UAPI: Strukturen mit starken Typen statt magischer `usize`, `#[repr(C)]` mit Tests für Größe, Offset und Ausrichtung, eine einzige Umwandlung von internem `errno` in `-errno` und eine saubere C-Grenze für Module ohne Rust-Typen, `Result`, Traits oder interne Allokatoren. Zahlen und Layouts über den Code zu verstreuen erzeugt stille Abweichungen mit glibc oder systemd.

## 6. Trade-offs zwischen Leistung, Isolierung und Verifizierbarkeit

Jedes Modell weist unterschiedliche Kosten zu. Der Monolithische erzielt Leistung durch direkte Aufrufe und einfachen Start, mit großer TCB und der Auswirkung eines fehlerhaften Treibers auf den gesamten Kernel. Der Mikrokernel gewinnt Isolierung und Neustart von Diensten gegen IPC, Kontextwechsel und Protokolle; ohne IPC-Budget verschlechtert sich die Leistung. Der Framekernel sucht Leistung nahe dem Monolithischen mit begrenzter TCB, abhängig von Solidität und Ausdrucksstärke des Frameworks und davon, dass die TCB nicht wächst. Der Unikernel reduziert die Oberfläche zum Preis, keinen allgemeinen Userspace auszuführen. Der hybride Multi-ABI-Kernel nutzt Objekte wieder und isoliert Persönlichkeiten, vervielfacht aber Übersetzung und Tests. Der Userspace-Kernel bietet Isolierung und Portabilität, mit Abhängigkeit vom Host und Grenzen bei Leistung und Hardware; FTL, WSL1 und Trames sind keine Bare-Metal-Kernel.

Die Treiber konzentrieren den Trade-off. Ferrite und Rux integrieren sie in den Kernel; Ferrix isoliert sie in Ring 3 mit IOMMU und verlangt ABI, Lebenszyklus und Neustartpolitiken; Asterinas verwendet ein typisiertes Gerätemodell (`Driver<B>`, `ClassDevice<C>`, `Attr<D>`); Zinnia lädt gemeinsame ELF-Module und bezahlt diese Flexibilität mit Werkzeugen und großen Stacks. Die Verifikation ist eine weitere Dimension: Rux kombiniert monolithisch mit formaler Verifikation, und eine kleine TCB entbindet nicht von semantischen ABI-, Nebenläufigkeits- oder Leistungstests.

## 7. Fallstudie: Kavrion und X

Kavrion übernimmt mit der Distribution X einen angepassten Framekernel (Stand 2026-12-20). Er platziert die TCB in `kernel-core` und `arch/x86_64`: MMU und Paging, IRQ, DMA, Kontext, Synchronisation auf niedriger Ebene, MMIO, CPU-Primitive, Timer, KMA-Loader und Benutzerkopien (`user_space`). Es ist der einzige Ort mit `unsafe`, mit `// SAFETY:`-Blöcken und sicheren APIs darum herum. Syscalls, Prozesse, VFS und Dateisysteme, Netzwerk, Treiber, DRM, Planung und Sicherheit verwenden sicheres Rust; `libs/*` (`ext4-ro`, `free-list-alloc`) sind reine Bibliotheken mit Host-Tests; KMA ist eine eigene Modul-ABI.

Die harten Regeln sollen die Erosion des Frameworks verhindern: Rust 2024, Toolchain fixiert auf 1.100.0, `no_std` + `alloc`, null externe Crates im Kernel außer dem vendorierten UEFI-Stub mit `uefi = "=0.42.0"`, Verbot von `unwrap()`, `expect()` und Makros `todo!()`/`unimplemented!()` außerhalb von Tests, typisierte Fehler (`Result`, `NotSupported`), Grenzen von 600 Zeilen pro Datei (weich) und 800 (hart) sowie `unsafe` nur in der TCB mit begrenzter Schuld in Loader, Kopien und Init von `kernel/src`. Logik für einen konkreten Compositor (Hyprland, wlroots) ist im Kernel oder Basisimage verboten.

Der Workspace hat 14 Mitglieder und einen mit `cargo metadata` verifizierten DAG: Nur `kernel` setzt Dienste zusammen; `kernel-abi` und `kernel-boot` hängen von nichts ab; `kernel-core` hängt von beiden ab; `kernel-fs`, `kernel-net` und `kernel-drivers` von abi und core; `kernel-gfx` und `kernel-libs` hängen von nichts ab; `kernel-user` von abi; keine Bibliothek hängt vom Kernel oder von Hardware ab.

Das Objektmodell unterscheidet acht Typen mit Rechten (`Process`, `Thread`, `VmObject`, `Channel`, `File`, `Socket`, `Device`, `Secret`), aber die Linux-ABI verwendet POSIX-Deskriptoren und Tabellen pro Prozess; das Design leitet KMA, gemeinsamen Speicher und eine eventuelle Treiberisolierung an. Grenzen: Benutzerkopien mit `EFAULT` und wiederherstellbare Fehler; IOMMU/VT-d per BDF und Deskriptorvalidierung, mit strenger DMA-Isolierung in Entwicklung; begrenzte Parser; ACPI und Checksums; KMA mit Ed25519-Signatur, Version und eingeschränkten Symbolen. Einschränkungen: Treiber im Kernel mit KMA, Ring 3 langfristig, historischer UP-Fokus und SMP in Entwicklung, und nur Mount- und UTS-Namespaces (der Rest `EINVAL` oder `ENOSYS`).

Kavrion kombiniert separate TCB, breite Linux-ABI und generischen Wayland-Smoke; Asterinas hat ausgereifteres DRM und Gerätemodell, aber Wayland offen (Issue #4070; dma-buf/PRIME PR #4518). Rux und Ferrite haben weiterentwickelte Budgets und Suites; Ferrix isoliert Treiber in Ring 3 und Zinnia führt Wayland und X11 auf realer Hardware aus.

## Schlussfolgerungen

Das Modell legt fest, wo sich die Privilegien konzentrieren und mit ihnen die TCB und die Kommunikationskosten. Der Framekernel balanciert einen Adressraum, ein Framework mit begrenztem `unsafe` und sichere Dienste, abhängig von Solidität und Ausdrucksstärke seiner APIs, vom Minimalismus und von Schranken gegen das Wachstum der TCB. Userspace-ABI und KABI sind unterschiedliche Probleme; Linux-Kompatibilität und Multi-ABI erfordern nicht das Laden von Linux-Modulen. Handles mit Rechten, typisierte UAPI und die Erfassung von Abweichungen reduzieren Fehlerklassen, ersetzen aber nicht die Verifikation von Semantik, Nebenläufigkeit und Leistung. Die vergleichende Evidenz zeigt, dass kein Modell Fehler von sich aus eliminiert; Entscheidungen werden mit Messungen validiert.

---

*Serie «Die Grenze des Kerns»: [Index](../introduccion-y-metodo/) · vorheriger: [Kernel-Design: Analyseframework und Methode — Die Grenze des Kerns — I](../introduccion-y-metodo/) · nächster: [ABI, Syscalls und Kompatibilität — Die Grenze des Kerns — III](../abi-syscalls-y-compatibilidad/).*
