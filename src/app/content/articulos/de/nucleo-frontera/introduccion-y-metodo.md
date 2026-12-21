---
title: "Kernel-Design: Analyseframework und Methode — Die Grenze des Kerns — I"
description: "Überblick über Kernel-Design: Definition und Userspace-Kernel-Grenze, Bewertungskriterien ABI, TCB und Evidenz, Panorama der Modelle, Quellenmethode und Grenzen."
keywords: ["Kernel-Design", "Userspace-Kernel-Grenze", "Userspace-ABI", "KABI", "TCB", "Framekernel", "Forschungsmethodik", "Evidenzstufen", "Betriebssysteme", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 1
categories: ["Technologie", "Forschung", "Betriebssysteme", "Kernel-Design"]
image: "/images/blog/nucleo-frontera-1.webp"
---

# Kernel-Design: Analyseframework und Methode — Die Grenze des Kerns — I

## Zusammenfassung

Dieser erste Teil etabliert das Analyseframework: was ein Kernel ist, welche Mindestfunktionen er übernimmt und warum die Userspace-Kernel-Grenze das Risiko konzentriert. Es werden drei Kriterien definiert — beobachtbarer ABI-Vertrag, kleine und auditierbare TCB sowie reproduzierbare Evidenz —, das Panorama der Modelle zusammengefasst und die Methode mit Quellen A, B und C, Stufen E1–E5 und kontextualisierten Messungen beschrieben. Die Grenzen werden erklärt und Kavrion und X als begrenzte Fallstudie vorgestellt.

## 1. Definition und Funktionen des Kernels

Ein Kernel ist die privilegierte Software, die zwischen Hardware und Benutzerprozessen vermittelt. Er beschränkt sich nicht darauf, Syscalls auszuführen: Er bestimmt, was jeder Prozess beobachten und ändern kann, wie die CPU aufgeteilt wird, welcher Speicher sichtbar ist und welche Operationen die Privilegiengrenze überschreiten. Daraus ergeben sich fünf Mindestfunktionen:

- **CPU-Isolierung und -Multiplexing**: Planung, Kontextwechsel, Interrupts und Timer;
- **Speicherverwaltung**: Übersetzung virtueller Adressen, Schutz von Adressräumen, Zuweisung und Rückgewinnung von Seiten;
- **Kommunikation nach außen**: Syscalls, Signale, IPC, Sockets, Dateien und Geräte;
- **Zugriffskontrolle**: Credentials, Capabilities, Berechtigungen und Isolierung zwischen Prozessen und Containern;
- **Boot und Herunterfahren**: Firmware, Laden des Kernels, initramfs, `init` und Übergang in den Userspace.

Diese Funktionen sind unabhängig von Sprache und Organisationsmodell; es empfiehlt sich zu bewerten, was jedes Design garantiert, bevor man bewertet, wie es es implementiert.

## 2. Die Userspace-Kernel-Grenze als nicht vertrauenswürdige Oberfläche

Die kritische Grenze ist Userspace → Kernel. Jede Angabe, die sie überschreitet, stammt aus unprivilegiertem Code und ist nicht vertrauenswürdig: Zeiger, Längen, Deskriptoren, ABI-Strukturen, Netzwerknachrichten und Gerätedaten. Ein sicheres Design reduziert die Operationen, die die Grenze überschreiten, und macht ihre Regeln explizit: Kopien von und zum Benutzer mit Bereichs- und Überlaufprüfung, wiederherstellbare Fehler (`EFAULT`), Benutzer-Seitenfehler, die den Prozess und nicht den Kernel beenden, sowie Grenzen pro Prozess oder Objekt.

Fünf weitere Grenzen vervollständigen die Analyse: Kernel → Hardware (DMA ohne IOMMU und ohne Deskriptorvalidierung), Netzwerk → Kernel (begrenzte Parser), Firmware → Kernel (ACPI und Checksums, nicht ausführbare Daten), Build → Artefakt (fixierte Toolchain, SBOM und Signaturen) und Module → Kernel (eigene ABI, Version, Signatur und minimale Privilegien). Teil V behandelt sie ausführlich.

## 3. Bewertungskriterien: ABI, TCB und Evidenz

Die Serie bewertet die Kernel anhand von drei Kriterien, die unabhängig von Sprache und Popularität sind.

**Beobachtbarer ABI-Vertrag.** Die Userspace-ABI ermöglicht die Ausführung bestehender Binärdateien: Syscall-Nummern, Aufrufkonvention, Layouts, `errno`, Flags, ioctls, Semantik von `/proc` und `/sys`, netlink, ELF, Signale und futex. Sie wird durch die Ausführung realer Programme gemessen — glibc, bash, coreutils, systemd, NetworkManager, xpm, Mesa, Compositor —, nicht nur anhand von Tabellen. Die interne KABI von Linux (Strukturen, Symbole und `.ko`-Module) ist instabil und ein anderes Ziel: Die Userspace-ABI kann ohne Linux-Code neu implementiert werden. Die Bewertung verlangt `-ENOSYS` für Nicht-Implementiertes, die Unterscheidung eines korrekten Stubs von einer gefährlichen Annäherung, die Erfassung jeder Abweichung mit Grund, Auswirkung, Tests und Datum sowie keine Fälschung von `uname` oder Versionen.

**Kleine und auditierbare TCB.** Der TCB ist der Code, dessen Korrektheit für die Sicherheit notwendig ist. Das Kriterium verlangt aufzuzeigen, wo `unsafe` lebt, welche sicheren APIs es umschließen, welche automatischen Schranken seine Ausbreitung verhindern, wie viel er wiegt und welche Teile formale Verifikation oder Nebenläufigkeitsmodelle haben. Eine kleine TCB braucht solide APIs und mechanische Kontrolle, um eine Garantie zu sein.

**Reproduzierbare Evidenz.** Jede starke Aussage muss sich bis zu einem Log, Befehl oder Test zurückverfolgen lassen. Ein „Grün“ ohne Profil, Beschleunigung (KVM oder TCG), CPUs, Speicher, Timeout und Protokoll ist keine Evidenz. Es werden Negativkontrollen verwendet (die Prüfung brechen und bestätigen, dass sie fehlschlägt) und die Skala aus Abschnitt 5.

## 4. Panorama der Organisationsmodelle

Sechs Familien fassen die Designs zusammen; die Tabelle erfasst Organisation, Kosten und Beispiele, und Teil II entwickelt Modelle, TCB, Handles mit Rechten und Trade-offs.

| Modell | Organisation | Vorteile | Kosten | Beispiele |
|---|---|---|---|---|
| Monolithisch | Dienste und Treiber teilen Adressraum und Privilegien | Direkte Aufrufe, Leistung, einfacher Start | Große TCB; ein fehlerhafter Treiber betrifft alles | Linux, BSD, Ferrite, Rux |
| Mikrokernel | Nur IPC, Scheduling und Speicher im Kernel; Treiber und FS im Userspace | Isolierung und Neustart von Diensten | IPC-Kosten, Kontextwechsel, Protokolle | seL4, Redox, QNX |
| Framekernel | Ein Adressraum; ein Framework kapselt `unsafe`; Dienste in sicherem Rust | Leistung nahe am Monolithischen, begrenzte TCB, sichere APIs | Disziplin bei APIs und Abhängigkeiten; Risiko wachsender TCB | Asterinas, Kavrion |
| Unikernel | Kernel und Anwendung in einem Abbild verlinkt | Minimaler Umfang und minimale Oberfläche | Führt keinen allgemeinen Userspace und keine Desktops aus | MirageOS, spezialisierte Apps |
| Hybrid / Multi-ABI | Gemeinsamer Kern mit Persönlichkeiten für mehrere ABIs | Wiederverwendung von Objekten zwischen ABIs | Übersetzung und Tests vervielfacht | Scarlet, Windows NT |
| Userspace-Kernel | Die Kompatibilitätsschicht läuft auf einem anderen Kernel | Isolierung und Portabilität | Abhängigkeit vom Host; begrenzte Leistung und Hardware | gVisor, WSL1, FTL |

Die realen Projekte nehmen Zwischenpositionen ein: Ferrix behält einen monolithischen Kernel bei, verschiebt Treiber aber in Ring 3 mit IOMMU; Asterinas und Kavrion übernehmen Framekernel; Zinnia ist modular mit ELF-Treibern; Scarlet kombiniert einen nativen Kern mit Linux-, Android- und xv6-Persönlichkeiten über gemeinsame Objekte. Die Klassifizierung ist orientierend.

## 5. Methode, Quellen und Evidenzstufen

Das Kompendium trennt drei Quellentypen und zwei Ebenen: den lokalen Fall und die vergleichende öffentliche Forschung.

| Stufe | Quelle | Verwendung | Vorsichtsmaßnahmen |
|---|---|---|---|
| A | Lokaler Code, Dokumentation und reproduzierbare Messungen | Architektur, Mechanismen, Befehle, Grenzen, Größen und Tests | Die Dokumentation kann veraltet sein; Datum, Profil, Beschleunigung und Befehl angeben |
| B | Repositories, öffentliche Dokumentation, Releases und Checklists | Vergleichsmatrix, Muster, Lehren und Anforderungen von Wayland/DRM | Selbstdeklarierte Zahlen; mit Tests, Releases und Logs abgleichen; Lizenz prüfen |
| C | Sekundäre Zusammenfassungen, Presse und Diskussionen | Erste Entdeckung | Nicht als einzige Evidenz für Fähigkeiten oder Leistung verwenden |

Für den lokalen Fall wurde die Autoritätsdokumentation gelesen (Architektur, Design pro Subsystem, Standards, Roadmap, ADR) und die jedes Komponenten; der Code wurde überprüft, wenn eine kritische Zahl oder ein kritisches Verhalten es erforderte; Befehle, Logs, Artefakte und Testdaten wurden untersucht; `.rs`-Dateien wurden gezählt unter Ausschluss von `target/`, `.git/`, `vendor/`, `.local/` und Werkzeugen mit eigenem Workspace; und Binärdateien und Images wurden mit `stat` gemessen. Die Zählung verwendet Dateizeilen — Inline-Tests und Kommentare eingeschlossen — und wird datiert. Die Größe der ISO umfasst Live-Kernel, initramfs, Rootfs-Squashfs, Loader und Metadaten und variiert mit Profil, Cache und Datum; ein offizielles initramfs von 13 KiB wird nicht mit einem Arch-Live von ~236 MiB verglichen.

Für Leistung werden `Startup finished in ...` von systemd und die Wanduhrzeit bis zum Login im Serienlog verwendet; Kernel/initramfs und Userspace werden getrennt, und Firmware und Stub werden mit frühen Markierungen gemessen. Jede Messung gibt Profil, Release/Debug, KVM/TCG, CPUs, RAM und Rootfs an. Der Vergleich mit Linux erfordert dieselbe Hardware, dasselbe Rootfs und dieselben Dienste, wobei reiner Userspace von Kernel+Init+Userspace getrennt wird.

Für externe Projekte wurden kombiniert: Entdeckung per Stichwörtern (`rust kernel linux abi compatible`, `wayland kernel language:Rust`), Lesen von READMEs, Überprüfung von Identität, Lizenz und Standardzweig (relevant bei Umschreibungen wie Zinnia), Primärdokumentation (`ARCHITECTURE`, `TESTING`, `ROADMAP`, `BENCHMARKS`, Issues und PRs), Inspektion des Baums, Klassifizierung in Tier A, Tier B oder angrenzend und Extraktion von Lehren.

Die Qualitätskriterien sind Triangulation (Code, Log oder Dokumentation; bei externen Projekten README plus Tests oder Releases), Rückverfolgbarkeit (jede Zahl verlinkt auf eine Quelle; Unbestätigtes wird markiert), Trennung der Ebenen (expliziter Ursprung), Aktualität (datierter Snapshot) und Neutralität (auch Grenzen und Fehlschläge).

| Stufe | Definition und Beispiel | Vertrauen |
|---|---|---|
| E1 | Lokal gemessen und mit Log reproduzierbar, wie `Startup finished in 3,8 s` in einer VM | Hoch für diese Umgebung; nicht verallgemeinerbar |
| E2 | Grüner Test im Repository, wie 2797 im Workspace oder 729 in `mkxiso` | Hoch für das, was er abdeckt; deckt möglicherweise keine reale Integration ab |
| E3 | Dokumentiert ohne Log, wie Zeilen oder Binärgröße in einer README | Mittel; im Code oder Artefakt verifizieren |
| E4 | Externe Fähigkeitserklärung, wie „führt GNOME Wayland aus“ in einer README ohne Logs | Niedrig bis zur Verifikation von Releases oder Tests |
| E5 | Gerücht oder sekundäre Zusammenfassung | Sehr niedrig; nur zur Entdeckung |

Lokale Zahlen werden mit Datum und Kontext E1–E3 gekennzeichnet; externe als E3 oder E4, sofern keine starke öffentliche Evidenz vorliegt. Popularität misst nicht technische Relevanz: Kleine Projekte des Snapshots liefern konkrete Praktiken.

## 6. Grenzen, Vergleichbarkeit und Aktualisierung

Der Stand von Kavrion und X ist der 2026-12-20; der der externen Projekte der 2026-12-18. Beide Bäume ändern sich, sodass Größe, Leistung und Sterne veraltet sein können. Es wurden keine neuen Tests ausgeführt: Vorhandene Ergebnisse werden gesammelt und Baum- und Artefaktgrößen gemessen. Ebenso wurde nicht jedes externe Projekt geklont und ausgeführt; selbstdeklarierte Fähigkeiten werden mit Primärquellen, Tests, Releases und expliziten Grenzen abgeglichen, aber die Tabellen sind orientierend, keine rechtlichen Audits.

Die Vergleichbarkeit ist begrenzt: Die Kriterien für „Kernel“, „Userland“ und „unterstützt Wayland“ variieren, und die Zeilenmetriken hängen davon ab, ob Tests, Kommentare oder Werkzeuge enthalten sind. Lizenzen werden gemäß Metadaten in SPDX zusammengefasst; vor der Wiederverwendung von Code müssen `LICENSE` und `NOTICE` geprüft werden. Es werden keine Geheimnisse oder Infrastrukturdaten veröffentlicht.

Die Aktualisierung ist ein fester Ablauf: eine Änderung an Architektur, Leistung, Tests, Release oder Status erkennen; die Zahl im Themendokument korrigieren; Datum und Befehl hinzufügen; Status und Risiken aktualisieren; Links prüfen; und neue Quellen mit Datum erfassen. Eine Aussage ist verifiziert, wenn ein reproduzierbarer Ablauf, eine Umgebung und ein Log vorliegen, ein Test, der fehlschlägt, wenn die Funktionalität bricht — idealerweise mit Negativkontrolle —, schriftliche Einschränkungen und, bei externen Projekten, eine Primärquelle mit Tests oder Release.

## 7. Fallstudie: Kavrion und X

Kavrion und die Distribution X sind eine begrenzte Fallstudie mit lokal gemessenen Daten und eigenen Grenzen. Sie sind nicht das einzige Thema noch das Beurteilungsraster für andere Projekte; die Kriterien werden auch auf Linux, BSD, seL4, QNX, Redox, Asterinas, Ferrix, Ferrite, Rux, Zinnia, Scarlet und justOS angewendet.

| Aspekt | Daten des Snapshots 2026-12-20 |
|---|---|
| Kernel | Kavrion, in Rust geschrieben |
| Modell | Framekernel: ein Adressraum; TCB in `kernel-core` und `arch/x86_64`; Dienste in sicherem Rust |
| Vertrag | Userspace-ABI Linux x86_64; implementiert nicht die interne KABI von Linux und lädt keine `.ko`-Module |
| Distribution | X |

Der Vergleich mit anderen Projekten stützt sich auf öffentliche Quellen; die Aussagen über Kavrion auf Code, Dokumentation und lokale Messungen. Der Fall illustriert Entscheidungen mit lokaler Evidenz und extrapoliert keine Schlussfolgerungen auf alle Kernel. Die folgenden Teile entwickeln jede Schicht des Designs und schließen mit Stand der Technik, Mustern und Agenda.

## Schlussfolgerungen

Das vorgeschlagene Framework trennt drei Fragen, die oft vermischt werden: welchen Vertrag der Kernel dem Userspace bietet, welcher Code korrekt sein muss, um die Sicherheit zu gewährleisten, und welche Evidenz jede Aussage stützt. Die Userspace-Kernel-Grenze ist der Punkt mit dem höchsten Risiko und das praktische Kriterium zur Beurteilung von Designs: Eine kleine TCB verlangt solide und ausdrucksstarke sichere APIs, und eine breite ABI verlangt die Ausführung realer Programme mit korrekter Semantik. Die Methode mit Quellen A/B/C, Stufen E1–E5 und kontextualisierten Messungen vergleicht Projekte mit ungleicher Reife, ohne selbstdeklarierte Zahlen in Fakten zu verwandeln. Die Grenzen sind explizit: datierter Snapshot, keine neuen Testkampagnen und teilweise Vergleichbarkeit. Teil II behandelt die Organisationsmodelle, die Vertrauensgrenze, Handles mit Rechten und ihre Trade-offs.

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

---

*Serie «Die Grenze des Kerns»: [Index](../introduccion-y-metodo/) · nächster: [Organisationsmodelle und Vertrauensgrenze — Die Grenze des Kerns — II](../modelos-de-kernel-y-frontera-de-confianza/).*
