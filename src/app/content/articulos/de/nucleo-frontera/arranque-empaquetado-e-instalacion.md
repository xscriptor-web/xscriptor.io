---
title: "Boot, Paketierung und Lebenszyklus — Die Grenze des Kerns — IX"
description: "Überprüfung der UEFI-Boot-Kette, Image-Formate, initramfs, Kernel-Paketierung, Installer, Live-Medien, Lebenszyklus und Lieferkette."
keywords: ["UEFI", "systemd-boot", "UKI", "initramfs", "Secure Boot", "TPM", "Reproduzierbarkeit", "Kernel-Paketierung", "Installer", "Live-ISO", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 9
categories: ["Technologie", "Forschung", "Betriebssysteme", "Boot"]
image: "/images/blog/nucleo-frontera-9.webp"
---

# Boot, Paketierung und Lebenszyklus — Die Grenze des Kerns — IX

## Zusammenfassung

Dieser Teil prüft die UEFI-Boot-Kette, Image-Formate, A/B und Rollback, initramfs, Kernel-Paketierung und -Richtlinie, Installer, Live-Medien und Lieferkette. Er vergleicht Ferrix, Ferrite, Rux, Zinnia, Asterinas, justOS und Scarlet (Snapshot 2026-12-18) und nutzt Kavrion/X (Snapshot 2026-12-20) als abgegrenzten Fall.

## 1. Boot-Kette: Stufen und Zuständigkeiten

Unter x86_64 UEFI validiert jede Boot-Stufe, was sie erhält: Firmware und Loader gehören nicht zum Vertrauenskern des Kernels.

| Stufe | Zuständigkeit | Vertrag |
|---|---|---|
| UEFI-Firmware | POST, Speicher, PCIe, Eingabewahl | Speicherkarte, GOP, RSDP |
| Loader oder Stub | Kernel, cmdline und initrd laden | UEFI-PE, Limine, GRUB, systemd-boot, PVH oder Linux-Protokoll |
| Kernel | Architektur, Speicher, Scheduler, VFS und Treiber | versioniertes `BootInfo` mit *magic* und Version, cmdline, initrd |
| Initramfs | `root=` auflösen, Wurzel und Pseudo-Dateisysteme mounten, init ausführen | `root=`, UUID oder Label, `argv` |
| Init und Userspace | PID 1, Targets, getty, Login, Dienste | systemd oder anderer init |

Der Loader-Kernel-Vertrag muss explizit und versioniert sein: `BootInfo` mit *magic*, Version, Speicherbereichen, initrd und cmdline; der Kernel validiert Bereiche, Ausrichtung und Checksums und führt keine Loader-Daten aus. Linux nutzt EFI-Stub, GRUB oder systemd-boot. Bewährte Praktiken: reduziertes initramfs, vorheriger Kernel und vorheriger Eintrag als Rückfall, Prüfung des Images vor dem Ändern von `default` sowie Secure Boot, Signaturen und TPM innerhalb einer Recovery-Richtlinie. Testen in OVMF mit Secure Boot entspricht keiner Produktions-Vertrauenskette.

## 2. Boot-Image-Formate, A/B und Rollback

Die UKI (*Unified Kernel Image*) ist ein PE mit Kernel, initramfs, cmdline und Metadaten in Sektionen; `systemd-stub` exponiert sie und systemd-boot kann sie starten. Sie bringt atomare Aktualisierung, PE-Signatur und TPM-Messung, hängt aber vom Linux-Protokoll und den Werkzeugen von `systemd-stub` ab. Ein eigenes Image mit eingebettetem initramfs entkoppelt das Format und dient, wenn der Kernel den Linux-EFI-Stub nicht implementiert; dafür verlangt es eigene Spezifikation, Werkzeuge, Signatur und Verifikation.

Die A/B-Aktualisierung bewahrt zwei Slots oder ein Paar aus aktuellem und vorherigem Stand mit Version und Checksum. Vor dem Ändern von `default` wird die Kandidatin geprüft; der vorherige Eintrag muss weiter starten und das Rollback wird getestet. Grenzfälle sind Stromausfall, volle ESP, korrupte Version und Downgrade. Die FAT32-ESP ohne Journaling verlangt Schreibreihenfolge, Kopien und Verifikation. justOS nutzt A/B mit 24 MiB, SHA-256 und `BOOT.CTL`; Ferrix A/B mit Rückfall, Verifikation und verifizierten Stufen 0–12 auf x86_64, AArch64 und ARMv7-A; OchraOS A/B mit EROFS. Der Preis ist Speicherplatz, Slot-Bereinigung und Koordination mit Loader und TPM.

## 3. Minimales initramfs und echtes Rootfs

Das initramfs ist ein temporäres Archiv, das der Kernel im Speicher entpackt, um einen frühen Userspace auszuführen: Es findet die reale Wurzel, bereitet ihren Zugriff vor und führt `init` aus, ohne das installierte System zu ersetzen. Es enthält den Speichertreiber und nötige Module, löst `root=` per Gerät, UUID oder Label auf, mountet Blockschichten und Pseudo-Dateisysteme mit korrekten Rechten (`/run` 0755, `/dev/shm` 1777), kopiert die DNS-Auflösung, bildet ein NUL-terminiertes `argv` und diagnostiziert das Fehlen der Wurzel.

Die Trennung initramfs/rootfs reduziert Angriffsfläche und Zeit: Unter Linux erzeugen es mkinitcpio, dracut oder booster und es wird mit dem Kernel neu generiert; im Live-System enthält es Firmware und Module und wächst stark; Größenvergleiche müssen beide Fälle unterscheiden. Kernel und initramfs werden als Einheit signiert, versioniert und aktualisiert; das Auflösen von `ConditionNeedsUpdate` mit `touch /usr` und `systemd-update-done` vermeidet Arbeit beim ersten Boot.

## 4. Kernel-Paketierung, Richtlinie und Quellverteilung

Der Kernel ist ein kritisches Paket: Er stellt `linux` auf Arch-ähnlichen Systemen bereit, steht in Konflikt mit anderen Kerneln und enthält Image, initramfs, Header, Skripte und Richtlinie. Die Trennung von Daten und Richtlinie vom Binärartefakt erlaubt Regeländerungen ohne Neukompilierung. Eine deklarative Richtlinie mit Synchronisierungs-Hooks, Neuladen und Modulindex wendet konsistente Schutzregeln an und lehnt im *fail-closed*-Modus Transaktionen über Kernel, Boot oder Module ab, wenn sie fehlt oder ungültig ist. Eine eigene, versionierte, signierte und von Linux getrennte Modul-ABI vermeidet die Emulation von KABI und das Laden von `.ko`, verlangt dafür die Angabe der Kernelversion.

Ferrite nutzt Arch-PKGBUILDs und Wayland-Desktop mit labwc/wlroots; Ferrix kombiniert eigenes Userland und Debian-Binärdateien; Rux geht von Ubuntu 22.04/24.04 aus; Zinnia nutzt Void/xbps-artiges Bootstrap mit ELF-Treibern aus initrd; justOS installiert Debian auf JustFS; Asterinas nutzt AsterNixOS und Nix; Scarlet setzt Multi-ABI-Bundles zusammen. Ein Tarball mit `vendor/`, Skripten und SHA-256 dokumentiert den Baum, ist aber kein signiertes Release: Dieses verlangt Artefaktsignatur, reproduzierbare Quelle und SBOM.

## 5. Installer: Ablauf, Profile und Validierung

Der Installer ist ein Orchestrator mit überprüfbaren Zuständen: Er prüft UEFI, Werkzeuge, Assets, Netzwerk und Speicherplatz; konfiguriert Disk, *wipe*-Modus oder Dualboot, ESP, Sprache, Tastatur, Zeitzone, Hostname, Credentials und Profil; partitioniert GPT mit FAT32-ESP und ext4-Wurzel oder bereitet freien Platz vor; formatiert, mountet, installiert Pakete online oder aus lokalen Repositories, kopiert Kernel, initramfs und Werkzeuge, konfiguriert Identität, Benutzer, Gruppen und Shell, provisioniert Dienste und Einträge, validiert und unmountet.

Die nachgelagerte Validierung prüft Mounts und UUIDs, erforderliche Pakete, Abwesenheit nicht erlaubter Kernel, Schlüssel-Executables, Kernel-Layout und Einträge, Identität, Locale, fstab, Benutzer, Gruppen, Dienste und Netzwerk; wenn etwas fehlschlägt, bricht sie ab, ohne den Erfolgsmarker auszugeben. Die Autoinstallation nutzt einen cmdline-Parameter (`kavrion.auto=1` oder `xauto=1`) und eine `cidata`-Disk mit `x-install.json` und schlägt lautstark fehl, wenn etwas fehlt oder das Netzwerk nicht antwortet. Automatische E2E ersetzen nicht die Prüfung des vollständigen interaktiven Ablaufs in einer realen VM.

## 6. Live-Medien, native Paketierung und Lebenszyklus

Ein Live-Medium paketiert UEFI-/BIOS-Loader, Live-Kernel, initramfs mit Firmware und Modulen, komprimiertes Rootfs — squashfs oder erofs — und Werkzeuge. Die Online-Variante lädt von offiziellen Mirrors; die Offline-Variante bettet Repositories oder Pakete ein. Der Generator muss archiso-kompatible Profile, iso-/netboot-/bootstrap-Modi, Secure Boot, dm-verity, SBOM und Reproduzierbarkeit abdecken. Die Größe wird von initramfs und Rootfs dominiert. Ein von einer anderen Plattform geliehener Kernel vereinfacht das Bring-up, führt aber ABI-Abhängigkeit und fremde Marken ins Live-System ein; das installierte System muss mit eigenem Kernel starten.

Der installierte Lebenszyklus umfasst Aktualisierungen, Kernel-Hook, Image-Verifikation, Eintragswechsel, Sicherung, Rollback und ersten Boot mit funktionierendem Netzwerk und systemd. Die Trennung der Modulversionen und die Validierung von ABI und `vermagic` vermeiden inkompatible Ladungen. Haltbarkeit und Stromausfälle werden erklärt und getestet; ext4 ohne Journal bietet keine Journaling-Garantien.

## 7. Lieferkette und Reproduzierbarkeit

Die Kette umfasst Build und Artefakt: fixierte Toolchain, vendorisierte Abhängigkeiten, Signatur von Repositories und Paketen, Release-Schlüssel außerhalb des Repositories, SBOM und Checksums. Ein lokal signiertes Repository mit Laborschlüssel ist ein Laborfortschritt, kein Produktionsfortschritt. Eigenes Secure Boot und physisches TPM vervollständigen die Kette nur mit Recovery-Richtlinie und überprüfbarer Messung.

Bitgenaue Reproduzierbarkeit verlangt `SOURCE_DATE_EPOCH`, reproduzierbare Timestamps in mksquashfs, invariante Serial und Volume ID in FAT, deterministische Reihenfolge in tar und cpio, deterministische PE und GRUB SBAT sowie den Vergleich zweier Builds. SBOM (`pkglist`, `sbom.spdx.json`), SHA-256/512-Summen und GPG/CMS/PE-Signaturen dokumentieren das Ergebnis. Release-Signatur, vollständige Reproduzierbarkeit und Schlüssel-Audit stehen in Kavrion weiterhin aus.

## 8. Vergleich von Boot, Paketierung und Lebenszyklus

| Projekt | Boot | Paketierung und Userland | Lehre |
|---|---|---|---|
| Ferrix | Stufen 0–12; A/B mit Rückfall | Eigenes Userland und Debian; btrfs-Wurzel | Rollback und Tests pro Aussage |
| Ferrite | Eigener UEFI-Loader und vDSO | Arch-PKGBUILDs; labwc/wlroots | Standard-Paketierung ohne Kernel-Kopplung |
| Rux | Multiarchitektur-Kernel | Ubuntu 22.04/24.04; systemd 255 | Standard-Userland und LTP |
| Zinnia | Limine; ELF-Treiber aus initrd | Void/xbps-artiges Bootstrap | Kosten gemeinsamer Module |
| justOS | A/B 24 MiB, SHA-256 und `BOOT.CTL` | Debian auf JustFS; Boot-Pack RO | A/B-Slots und getrennte Treiber |
| Asterinas | OSDK, PVH/Firecracker | AsterNixOS; Self-Host Nix/Cargo | Reproduzierbare OSDK und ktest |
| Scarlet | Bundles; Hypervisor SHV | Basis, Desktop, Debian, Android | Isolierte Persönlichkeiten |

Ferrite, Rux, justOS und Zinnia verwenden bekannte Formate wieder und konzentrieren den Aufwand auf ABI und Richtlinie; Ferrix, Scarlet und Asterinas entwickeln mehr eigene Teile gegen höheren Wartungsaufwand. Aktualisierung und Rollback müssen getestet werden.

## 9. Fallstudie: Kavrion und X

UEFI lädt `BOOTX64.EFI` (EFI-PE32+-Anwendung). Der Stub holt GOP, Speicherkarte und RSDP, erfasst `LoadOptions` als UTF-16LE/ASCII-cmdline, ruft `ExitBootServices` auf und springt mit validiertem `BootInfo` in den Kernel. Der Kernel initialisiert Architektur, Speicher, Scheduler, VFS und Basistreiber. Das offizielle initramfs, freestanding und ohne libc, löst `root=`, `root=UUID=` oder `root=LABEL=` auf oder scannt ext4, mountet RW-Wurzel und Pseudo-Dateisysteme, kopiert `resolv.conf`, bildet `argv` mit NUL und führt `systemd` aus; systemd 262 als PID 1 erreicht `multi-user.target`, tty1 und ttyS0.

Die KBI (*Kavrion Boot Image*) ist ein EFI-Image mit Sektion `.kavrion`, das `initramfs.cpio` einbettet; sie ersetzt die UKI von `systemd-stub`, weil Kavrion eine EFI-Anwendung und kein Linux-Kernel ist. Sie liegt auf der ESP (`/boot/EFI/Linux/...efi`) und systemd-boot startet sie mit `root=UUID=...`. `x kernel sync` baut und prüft die KBI, bevor es `default` ersetzt, aktualisiert Eintrag und `loader.conf` (`timeout 0`, `default kavrion.conf`), bewahrt die vorherige als Rückfall und unterstützt `--stage`; `x kernel list/info/update/rollback` verwalten Versionen. Die ESP ist FAT32, obwohl das installierte System `/boot` nicht in fstab mountet; Installer und Live-System manipulieren sie jedoch. Risiken: Stromausfall, volle ESP, korrupte Version und Downgrade.

`kavrion-kernel` stellt `linux` bereit, steht in Konflikt mit `linux`, `linux-lts` und `linux-zen` und enthält UEFI-/KBI-Kernel, initramfs, Skripte, Werkzeuge und Richtlinie. Es wird mit `xpkg`/`makepkg` und `tools/build-packages.sh` gebaut; das lokale Repo `kavrion.db` ist mit GPG signiert (`sig_level=required`, Laborschlüssel) und umfasst historisch 11 `.xp` (6 Basis und 5 Desktop). `kavrion-kernel-policy` ist ein TOML, das xpm validiert: Das Profil `kavrion` vermeidet Arch-Repos, verlangt `kernel_provider = kavrion-kernel`, signierte Module und DKMS-Warnung, verweigert `linux-headers` und lässt Firmware/api-headers als optional; `arch-compat` aktiviert Arch-Repos, behält den Provider und blockiert Linux-Kernel. Die Regeln blockieren Arch-Kernel außer mit `--force`, schützen `kavrion-kernel*` und verlangen einen Provider; die Hooks synchronisieren den Kernel, laden die Richtlinie neu und aktualisieren den Modulindex. Es ist *fail-closed*: Ohne gültige Richtlinie lehnt xpm Transaktionen über Kernel, Boot oder Module ab. `xpm`, `xpkg` und `xpm-aur` nutzen eigenen Workspace und `scripts/repo-cargo.sh`; `mkxiso` erzeugt ISOs und `xtask dist` produziert Quellen mit `SHA256SUMS`, ohne ein signiertes Release zu sein.

`xinstall` startet auf tty1 mit Root-Autologin oder aus der Shell; der automatische Modus verlangt `kavrion.auto=1` oder `xauto=1` und eine `cidata`-Disk mit `x-install.json`. Der Konfigurator wählt Disk, Wipe/Dualboot, ESP, Sprache, Tastatur, Timezone, Hostname, Credentials, Profil `full` oder `core`, Desktop (`none`, Sway, Hyprland, Niri, KDE, GNOME), Virtualisierung, NetworkManager und `extra_packages` (Regex) und prüft den Platz: 10 GiB Basis + 5 `full` + 15 Desktop + 6 Virtualisierung, mit Anpassung von `MIN_SIZE` bei Dualboot; 45 GiB übersteigt `full`+Hyprland (30 Wurzel und 2 ESP). `install.sh` validiert JSON, UEFI, Werkzeuge, Assets und Platz; partitioniert GPT (FAT32-ESP, ext4-Wurzel) oder Dualboot; installiert mit xpm online oder aus Labor-Repos; kopiert Kernel, initramfs, Skripte und Utilities; konfiguriert Identität, Benutzer und Gruppen; provisioniert Dienste und Einträge; leert Caches; validiert mit `validate.sh` und gibt erst dann `KAVRION_INSTALL_DONE` aus. `validate.sh` deckt Mounts/UUIDs, Pakete, Abwesenheit von Linux-Kerneln, Executables, KBI-/systemd-boot-Layout, Identität, Locale, fstab, Benutzer, Gruppen, Dienste und Netzwerk ab.

Die dokumentierten E2E zeigen Umfang und Lücken. Das historische Offline-System installierte core mit ~210 Paketen (36 obligatorisch) in ~46–58 s und startete in ~28 s; die Online-ISO vom 2026-12-20 schloss core mit 41 Paketen und core+`cowsay` mit 42 ab; `full`+Hyprland wurde in einem früheren Build mit 111 Paketen und 117 Checks validiert und nicht auf jener ISO wiederholt. Der interaktive Ablauf steht in einer realen VM weiterhin aus.

Die Online-ISO wird mit `scripts/build-iso-online.sh` gebaut: Sie kompiliert Werkzeuge, UEFI-Kernel und initramfs und führt `mkxiso --allow-rootless` mit dem Profil `mkxiso/profile` aus; die Ausgabe geht nach `out/kavrion-online/`. Sie bettet weder `.xp` noch lokales Repo ein: Sie installiert Arch/AUR online und kopiert Kernel, Skripte und Werkzeuge vom Medium. Der Live-Kernel ist Linux von Arch (`linux` + `mkinitcpio-archiso`), weil Kavrion squashfs/ISO9660 nicht mountet; das installierte System startet Kavrion. Ein Branding-Hook schreibt `os-release`, `issue` und `motd`; der Snapshot zeigt noch „X Linux“ und `ID=xlinux`, und die Richtlinie verlangt, „Linux“ aus sichtbaren Zeichenketten zu entfernen. Boot mit GRUB UEFI + SYSLINUX BIOS, Einträge „install medium“ und „autoinstall“ (`kavrion.auto=1 xauto=1`); ISO ~1,2 GiB. Risiken: reale Interaktion von xinstall, Marke ohne „Linux“, robuster Online-Installer, Schlüssel/Secure Boot/TPM/Reproduzierbarkeit, geliehener Live-Kernel, ext4-Haltbarkeit ohne Journal/LUKS/btrfs und reale Hardware.

## Schlussfolgerungen

Die Boot-Kette verlangt explizite Verträge zwischen Firmware, Loader, Kernel, initramfs und init sowie getestetes Rollback. Die UKI integriert das Linux-Ökosystem; ein eigenes Image entkoppelt das Format gegen Spezifikation, Signatur und Werkzeuge. Die Kernel-Paketierung ist Systemrichtlinie: Provider, Hooks, Modul-ABI und *fail-closed*-Regeln bestimmen, was aktualisiert wird und wie wiederhergestellt wird. Die verglichenen Projekte zeigen gangbare Kombinationen mit unterschiedlichen Kosten. Kavrion und X decken die Kette mit KBI, systemd-boot, xpm, deklarativer Richtlinie, xinstall, Online-ISO und Validierung ab; ausstehend bleiben der interaktive Installer, die fremde Marke des Live-Kernels, die Produktionssignatur und die Reproduzierbarkeit.

---

*Serie «Die Grenze des Kerns»: [Index](../introduccion-y-metodo/) · vorheriger: [Grafik und Wayland-Sitzung — Die Grenze des Kerns — VIII](../graficos-y-wayland/) · nächster: [Größen, Leistung und Validierung — Die Grenze des Kerns — X](../tamanos-rendimiento-y-validacion/).*
