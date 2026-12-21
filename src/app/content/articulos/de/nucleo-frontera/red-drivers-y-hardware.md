---
title: "Netzwerk, Treiber und Hardware — Die Grenze des Kerns — VII"
description: "Analyse des geschichteten Netzwerk-Stacks, von TCP, DHCP, netlink, AF_UNIX, den Treibermodellen, PCIe, virtio, IOMMU/DMA, Tests und dem Fall Kavrion."
keywords: ["Netzwerk-Stack", "TCP/IP", "netlink", "AF_UNIX", "DHCP", "Treibermodelle", "IOMMU", "DMA", "PCIe", "virtio", "KMA", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 7
categories: ["Technologie", "Forschung", "Betriebssysteme", "Netzwerk & Treiber"]
image: "/images/blog/nucleo-frontera-7.webp"
---

# Netzwerk, Treiber und Hardware — Die Grenze des Kerns — VII

## Zusammenfassung

Dieser Teil untersucht den Netzwerk-Stack und das Treibermodell als Grenzen zwischen Userspace und Hardware: Link-, Netzwerk-, Transport-, Socket- und Konfigurationsschichten; TCP-Anforderungen; DHCP, netlink, AF_UNIX und Parser-Validierung. Er vergleicht vier Treibermodelle (Kernel, Userspace mit IOMMU, Module mit eigener ABI, typisiertes Gerät), PCIe-Busse, virtio, NVMe, xHCI, AHCI, ACPI/AML und TPM 2.0, DMA-Isolierung und Tests. Der externe Vergleich verwendet den Snapshot vom 2026-12-18; der Fall Kavrion den Stand vom 2026-12-20.

## 1. Geschichteter Netzwerk-Stack

Der Stack trennt Zuständigkeiten, damit jede Schicht ihre Eingabe validiert und der oberen einen stabilen Vertrag bietet. Jede Schnittstelle hat `ifindex`, Flags, Warteschlangen, MAC und Attribute in `sysfs`; FIB und ARP-Cache verbinden IP mit Nachbarn.

| Schicht | Zuständigkeit | Schnittstelle und Beispiele |
|---|---|---|
| Link | Frames, Loopback, Nachbarn, NIC | `lo`/`eth0`, ARP, virtio-net, e1000e, r8169; `ifindex`, Flags, `uevent` |
| Netzwerk | Adressierung, Routen, ICMP | IPv4, ICMP, Fragmentierung/Reassemblierung, FIB, netlink |
| Transport | Ende-zu-Ende-Übergabe | UDP; TCP mit Zuständen, Retransmission und Fenster |
| Sockets | Vertrag mit Userspace | `AF_INET`, `AF_UNIX`, `AF_NETLINK`; `SO_*`, Timeouts, `sendmsg`/`recvmsg` |
| Konfiguration | Adresse, Routen und DNS | DHCP-Client, NetworkManager, `/etc/resolv.conf` |

Virtuelle und physische NICs unterscheiden sich bei Interrupts, Warteschlangen und Speicher; Loopback bewahrt die lokale Übergabe. Monolithische Kernel (Linux, BSD, Ferrite, Rux) integrieren den vollständigen Stack; Mikrokernel verlagern Protokolle oder Treiber in den Userspace. DragonOS priorisiert netns, `veth`, Bridges und `nftables`; Desktop-orientierte Kernel Sockets und DNS. Ferrite und Ferrix erklären Netzwerk mit `curl` HTTPS, `git clone` und `sshd`; Ferrix ergänzt physische NICs.

## 2. Funktionale Anforderungen an TCP

Der anfängliche Handshake und `send` stellen kein TCP dar. Der beobachtbare Vertrag umfasst Verbindungsaufbau (SYN, SYN-ACK, ACK), geordneten Abschluss (`FIN_WAIT_*`, `CLOSE_WAIT`, `TIME_WAIT`) und RST. Die Zustandsmaschine koordiniert Sequenzen, kumulative ACKs, Retransmission per Timeout (RTO) mit geschätztem RTT, Fast Retransmit, Reassemblierung außerhalb der Reihenfolge und Empfangspuffer. Das Peer-Fenster, `window scaling` und eine einfache Staukontrolle begrenzen das Volumen in flight; `SO_SNDBUF`/`SO_RCVBUF` und Timeouts machen es zugänglich. `TCP_NODELAY`, Keepalive, `MSG_PEEK` und `shutdown(SHUT_*)` sind Teil der ABI.

Fehler ebenfalls: ins Socket gespiegeltes ICMP unreachable, Timeouts, `EADDRINUSE`, `ECONNREFUSED`, `ECONNRESET` und `EPIPE`. Auf der Serverseite verlangen `bind`, `listen` und `accept`/`accept4` korrekte Backlogs und Adressen. Die Validierung erfordert simulierte Paketverluste, Latenz und Umordnung, gleichzeitige Verbindungen, große Übertragungen mit SHA-256, abrupten Abschluss und `TIME_WAIT`. Ferrite integriert Netzwerk in seine differenzielle ABI-Suite; Rux erklärt AF_UNIX, netlink, binder und io_uring; DragonOS deckt netns und nftables ab, aber Netzwerkbreite bedeutet nicht Desktop.

## 3. DHCP, netlink und Netzwerkkonfiguration

DHCP bezieht Adresse, Maske, Gateway und DNS über Discovery, Offer, Request und ACK. Der Client speichert das Lease und plant Erneuerung (T1) und Rebinding (T2); die Daten werden auf Schnittstelle und FIB angewendet und an den Userspace gemeldet. Wenn der Kernel die Adresse schreibt, aber nicht Route oder ARP, täuscht NetworkManager eine Verbindung vor, während der Verkehr die Konfiguration ignoriert. `NETLINK_ROUTE` bedient Dumps (`RTM_GETLINK`, `GETADDR`, `GETROUTE`), ACK/DONE, Gruppen und Mutationen von Link, Adresse und Route, die `iproute2` und NetworkManager nutzen; es bewahrt die `nlmsg_pid` des Senders und toleriert Padding und Ausrichtung. `NETLINK_GENERIC` deckt generische Familien ab; `NETLINK_KOBJECT_UEVENT` meldet Änderungen mit Gruppen, Unicast/Multicast, Snapshot beim Binden, `IFINDEX`, Inventarwiederholung (`/dev/char`, `/dev/block`) und beschreibbarem `uevent` in `sysfs`.

Kontrolle und Daten teilen Zustand: `ip link/addr`, Routen und ARP verändern reale Strukturen. Initramfs kopieren `resolv.conf`; NetworkManager und systemd konfigurieren aus dem Userspace. Ferrite, Rux und Ferrix integrieren Arch-, Ubuntu- und Debian-Userlands; alle hängen davon ab, dass netlink und `sysfs` den Zustand widerspiegeln.

## 4. AF_UNIX, Credentials und Parser-Sicherheit

`AF_UNIX` unterstützt `SOCK_STREAM`, `SOCK_DGRAM` und `SOCK_SEQPACKET`, mit Namen im Dateisystem oder abstrakten (`@nombre`). Sitzungs-Sockets liegen in `$XDG_RUNTIME_DIR` mit Rechten `0700`; der Kernel wendet Ownership und umask an. `SCM_RIGHTS` überträgt das reale Objekt des Deskriptors, keine Kopie der Flags; `dup` und die Weitergabe über Sockets erhalten den Zustand. `SCM_CREDENTIALS`, `SO_PASSCRED`, `SO_PEERCRED` und `SO_PASSPIDFD` authentifizieren den Sender in D-Bus, systemd und logind. `sendmsg` für große Ströme, `shutdown` und `ioctl(SIOCOUTQ)` ohne `ENOTTY` vervollständigen, was Wayland, D-Bus, NetworkManager, `dbus-coredump` und Container nutzen.

Netzwerksicherheit behandelt jedes Paket als nicht vertrauenswürdige Daten. Die Parser validieren Längen, Offsets, Checksums, Optionen und Überlappungen von Fragmenten und begrenzen Schleifen und Allokationen. Netfilter oder eBPF bleiben außerhalb eines minimalen Umfangs ohne Politik, die sie rechtfertigt: Sie erweitern die Angriffsfläche und erfordern Tests. TLS und GPG gehören in den Userspace; der Kernel liefert Sockets, Zeit, `getrandom` und Dateisystem. Die Verlagerung des Stacks in den Userspace tauscht dieses Risiko gegen IPC und Dienstberechtigungen.

## 5. Treibermodelle und verglichene Beispiele

Hardware-Unterstützung trennt Discovery (UEFI/ACPI, PCIe ECAM, virtio), Ressourcen (BAR, Memory Space, Bus Master, IRQ/MSI/MSI-X, DMA), Gerätemodell (Probe, `sysfs`/`uevent`, devtmpfs, Energie) und Treiber.

| Modell | Mechanismus | Vorteil | Kosten oder Anforderung | Beispiele |
|---|---|---|---|---|
| Im Kernel mit Features | Treiber im Kernel, optionale Ladung | Leistung und direkter Zugriff | Ein Fehler betrifft den Kernel; konservative Richtlinien | Ferrite, Rux, Linux, BSD |
| Userspace mit IOMMU | Handles (`IoMapping`, `Interrupt`, `Vmo`, `Channel`) an einen Manager; isolierter Treiber | Isolierung, Neustart, eingeschränktes DMA | IOMMU obligatorisch, Treiber-ABI, Ringe und Lebenszyklus | Ferrix (Ring 3), Redox, qunix (geplant) |
| Module mit eigener ABI | Signiertes Artefakt, begrenzte Symbole, kontrollierte Ladung | Erweiterbarkeit | Version, Signatur und sicheres Entladen | Kavrion KMA; ELF von Zinnia |
| Typisiertes Gerät | Typen für Bus, Klasse und Attribute | Weniger Downcasts und Klassenfehler | Ausgereiftes Framework | Asterinas (`Driver<B>`) |

Ferrix führt die Isolierung auf die Spitze: `devmgr` startet Treiber als Prozesse mit Deskriptorringen in einem VMO und Doorbell, nicht IPC pro Anfrage; die `Job`s erlauben ihren Neustart. Es verlangt IOMMU VT-d/SMMUv3 und ist Reifeziel. Ferrite hält Treiber im Kernel mit PCI-Blocklist, NVMe standardmäßig schreibgeschützt bis zur expliziten Autorisierung und GPT-Prüfung, administrativer Allowlist und geordnetem Herunterfahren bei Panik. Zinnia verwendet ELF-Bibliotheken aus initrd; es dokumentiert die Kosten von Cargo, eigenem Target und vtables, Grund seines C23-Zweigs. Kavrion trennt KMA von Linux und implementiert weder `.ko` noch KABI.

## 6. Busse, Geräte und Ressourcen

| Bus oder Gerät | Funktion und Anforderungen | Risiko- oder Reifehinweis |
|---|---|---|
| PCIe/ECAM | Enumeration, BAR, MSI/MSI-X | Bereiche und Überlappungen validieren |
| virtio | Block, Netzwerk, GPU 2D, Input, Konsole, 9p | QEMU-Basis; bildet keine physische Hardware nach |
| NVMe | Sende-/Abschlusswarteschlangen, Blöcke, Flush | Schreibung und Blocklist vor realer Hardware |
| xHCI/HID | USB, Tastatur, Maus, HID, Speicher | Ioctls und Deskriptoren; PS/2 als Alternative |
| NIC | virtio-net, e1000e, r8169 | Interrupts, Warteschlangen und SMP |
| AHCI/SATA | Disk und Boot-Verkabelung | Ergänzung zu NVMe |
| ACPI/AML | Tabellen, EC, Energie, Hotplug, Abschalten | Ohne AML gibt es weder Akku noch sauberes Abschalten |
| TPM 2.0 | Messung, Secure Boot, Geheimnisse | Firmware und Schlüssel; `swtpm` |
| HDA/Audio | ALSA/PipeWire | Außerhalb des ersten MVP |

Die Deskriptoren von NVMe, virtio oder HID enthalten Indizes und Längen, die validiert werden müssen, ebenso wie ACPI und Firmware. Zinnia integriert uACPI und führt Weston/X11 auf einem ThinkPad E14 G7 aus; Ferrix bringt Disk und Netzwerk in Ring 3; Nyx stellt sich GPU Gen9 und Wi-Fi auf einem realen Laptop; die meisten bewegen sich in QEMU oder auf ein oder zwei Maschinen. Wi-Fi erfordert Firmware, 802.11 und mac80211 und liegt außerhalb eines MVP.

## 7. DMA-Isolierung, IOMMU und Hardwaresicherheit

Das Bedrohungsmodell umfasst Kernel→Hardware: Ohne IOMMU kann ein fehlerhaftes Gerät oder ein fehlerhafter Treiber beliebigen Speicher schreiben. Die IOMMU übersetzt Geräteadressen und begrenzt jede Domäne; pro BDF erhält jedes Gerät die DMA-Seiten, die es braucht, und der Kernel validiert Puffer und Längen. Zurückgegebene Deskriptoren werden validiert, bevor Speicher gemappt oder freigegeben wird, und Pins bestehen bis zum Abschluss der Übertragung. Bring-up-Richtlinien ergänzen die Basis: Allowlist für MMIO-Register (Ferrix), PCI-Blocklist, um Disks und Flash des Hosts nicht anzutasten, Schreibsperre bis zur expliziten Autorisierung (Ferrite), Validierung von ACPI und Firmware, Modulsignatur und Keyring mit Widerruf. TPM und Secure Boot decken den Boot ab, nicht DMA. Ferrix verlangt IOMMU für Ring 3; Asterinas typisiert Geräte im Kernel; Ferrite wendet konservative Richtlinien an; qunix plant Linux-Treiber im Userspace mit IOMMU; Redox übernimmt die Mikrokernel-IPC.

## 8. Tests von Netzwerk, Treibern und Validierung

Die Evidenz ist nach Ebenen gegliedert: Host-Tests für Parser, Layouts und Ioctls; Gast-Tests für Syscalls und Semantik; QEMU/OVMF-Smokes mit TCG und KVM; Integration mit Paketen, Netzwerk und Desktop; sowie Stress, Chaos, Fuzzing und formale Verifikation. Jedes Ergebnis nennt Profil, Beschleunigung, CPUs, RAM, Timeout und Log; ein Grün ohne diese Bedingungen hat keinen Beweiswert. Negativkontrollen — die Prüfung brechen und sehen, dass der Test fehlschlägt — validieren den Test.

Ferrite führt differenzielle ABI-Tests gegen den Linux-Host aus, neun Suiten (ABI, Audio, Netzwerk, ext4/JBD2, USB, CUDA, lockdep SMP, Parser, Loom/Kani), `selfhost` und Soak; Ferrix verlangt Evidenz pro Aussage und Verifikation nach Hunderten von QEMU-Abbrüchen; Rux kombiniert LTP (1.139/1.869), 2.706 Fälle, 164 Kani, 8 Loom, 4 SPIN und nächtliches Miri; Asterinas nutzt `ktest` und xfstests; Zinnia validiert in QEMU und auf einem physischen Laptop. Die repräsentative Matrix kreuzt TCG/KVM, 1/4/8 CPUs, 512 MiB/4 GiB/16 GiB, virtio-blk/NVMe, virtio-input/xHCI, virtio-net/e1000e, Debug/Release, Hashes und Screenshots.

## 9. Fallstudie: Kavrion und X

Stand 2026-12-20. Kavrion ist ein Rust-Framekernel mit Linux-x86_64-ABI, ohne Linux-KABI, in der Distribution X. Im Netzwerk umfasst das Inventar Loopback, ARP, virtio-net, e1000e und r8169; IPv4, ICMP und grundlegende Fragmentierung/Reassemblierung; UDP und TCP mit Retransmission von SYN und Daten, RTO/RTT, Reassemblierung außerhalb der Reihenfolge, Peer-Fenster, minimale Staukontrolle, `TIME_WAIT` und Keepalive; Sockets `AF_INET`, `AF_UNIX` und `AF_NETLINK` mit Optionen `SO_*`, Timeouts, `MSG_PEEK`, `sendmsg/recvmsg` und `sendmmsg`. Der DHCP-Client deckt Erneuerung und Rebinding ab; in QEMU user-net verwendet er `10.0.2.15/24`, Gateway `10.0.2.2` und DNS `10.0.2.3`, und NetworkManager verwaltet `lo` und `eth0`. Das initramfs kopiert `resolv.conf` in das Wurzelverzeichnis. Im erklärten Stand von 2026-12 wurden WAN-Ausgang mit `curl` HTTPS in QEMU, `ip a`/`ip route`, HTTP/TCP gegen `10.0.2.2`, DHCP und NetworkManager verifiziert; ICMP `SOCK_DGRAM`/`SOCK_RAW` wurde nach dem Fehlschlagen von `ping` ergänzt, und der Code für `ping` oder `traceroute` sollte überprüft werden.

Netlink implementiert Dumps, ACK/DONE und Mutationen von `NETLINK_ROUTE`, den Kern von `NETLINK_GENERIC` und `NETLINK_KOBJECT_UEVENT` mit Snapshot und Inventar-Replay; FIB und ARP spiegeln `ip link/addr` und Routen wider. `AF_UNIX` unterstützt die drei Typen, `SCM_RIGHTS` über das reale `FdObject`, Credentials und abstrakte Sockets; es wird in Wayland, D-Bus, systemd, logind, NetworkManager, `dbus-coredump` und Containern verwendet. Das Netzwerk wird durch begrenzte Parser und Validierung von Checksums, Optionen und Überlappungen geschützt; netfilter/eBPF bleiben außerhalb des MVP und TLS/GPG bleiben im Userspace.

Bei der Hardware hat PCIe/ECAM Host-Tests; virtio deckt Block, Netzwerk, GPU 2D, Input, Konsole und 9p ab; es gibt Treiber/Smokes für NVMe, xHCI/HID mit USB in Entwicklung, AHCI/SATA für den Boot, Ethernet (virtio-net/e1000e/r8169), ACPI/AML für Tabellen, EC, Energie und Abschalten, TPM 2.0 über virtio/CRB mit `swtpm`, IOMMU/VT-d mit Domänen pro BDF in QEMU und eine HDA-Basis mit Host-Tests; Wi-Fi bleibt außerhalb des MVP. KMA definiert ein `.kmod` ELF64 `ET_REL` mit `.kma.meta` und `.kma.signature`, Ed25519-Signatur von 64 B plus `key_id` von 16 B, kanonischem Digest, Symbolen mit FNV-1a-Version, Semver-Abhängigkeiten in topologischer Reihenfolge, Refcount und Quieszenz; es verbietet TLS, `init`/`fini`-Arrays und W+X. Der Stand ist M0–M3 mit Tests und Fixtures; Rotation, Fuzzing/Formalisierung und Exports sind weiterhin ausstehend.

Die erfasste Matrix umfasst `dhcp-smoke`, `tcp-server-smoke`, `xpm-net-smoke`, `xpm-aur-smoke`, `tls-smoke`, `gpg-smoke`, `nvme`, `xhci`, `e1000e`, `iommu`, `aml`, `tpm`, `secureboot` und `matrix-smoke`, über TCG/KVM, 1/4/8 CPUs, 512 MiB/4 GiB/16 GiB RAM, virtio-blk/NVMe, virtio-input/xHCI, virtio-net/e1000e, virtio-gpu/headless und Debug/Release, mit seriellen Logs, Markern, Hashes und Screenshots. Erklärte Lücken: RX/TX-Planung unter Last und SMP; strikte DMA-Isolierung und Richtlinie für nicht vertrauenswürdige Geräte; physische Hardware NVMe/SATA, xHCI/HID, Ethernet und ACPI/EC/Energie; Wi-Fi und Bluetooth außerhalb des MVP; Diagnostik (`ethtool` grundlegend, `/proc/net`, `SOCK_DIAG`, verbleibende Optionen); Audio/HDA und reale Eingabe; Chaos mit Verlust, Korruption, Verbindungsabbruch und Suspend/Resume.

## 10. Grenzen und offene Agenda

Drei Lücken bestehen fort. Physische Hardware ist in der Minderheit (Ferrix, Zinnia und Nyx); Wi-Fi, Audio, Suspend und vollständiges USB sind eine andere Größenordnung. Strikte DMA-Isolierung wird als Ziel erklärt, selten mit Fehlermatrix und nicht vertrauenswürdigen Geräten. Die Evidenz ist meist ein QEMU-Smoke; differenzielle ABI-Tests, Deskriptor-Fuzzing und SMP-Chaos fehlen. Module mit eigener ABI erfordern Kompatibilität, Signatur und Widerruf; das Laden von `.ko` würde KABI implizieren. Die Agenda umfasst begrenzte reale Hardware mit Blocklist und Nur-Lesen, IOMMU pro Gerät, Suspend und Chaos sowie Standard-Observability.

## Schlussfolgerungen

Netzwerk und Treiber konzentrieren beobachtbare Kompatibilität und Hardwaresicherheit. Vollständiges TCP, DHCP mit netlink, `AF_UNIX` mit Credentials und realen Deskriptoren sowie begrenzte Parser sind das Minimum für Standard-Userspace. Bei Treibern schwankt das Design zwischen Kernel mit konservativen Richtlinien (Ferrite), Userspace mit IOMMU (Ferrix), Typisierung (Asterinas) und Modulen mit eigener ABI (Kavrion KMA). Kavrion zeigt einen breiten Stack und QEMU-Evidenz, mit Lücken bei physischer Hardware, strikter Isolierung, SMP und Chaos.

---

*Serie «Die Grenze des Kerns»: [Index](../introduccion-y-metodo/) · vorheriger: [Dateisysteme und VFS — Die Grenze des Kerns — VI](../filesystems-y-vfs/) · nächster: [Grafik und Wayland-Sitzung — Die Grenze des Kerns — VIII](../graficos-y-wayland/).*
