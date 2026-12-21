---
title: "Dateisysteme und VFS — Die Grenze des Kerns — VI"
description: "Studie über VFS, Pfadauflösung, klassische und moderne Mounts, ext4, tmpfs, Overlay, Page Cache, Berechtigungen, Konsistenz und Benachrichtigungen, mit Kernelvergleich und dem Fall Kavrion."
keywords: ["VFS", "Pfadauflösung", "Mounts", "openat2", "ext4", "Journaling", "tmpfs", "OverlayFS", "Page Cache", "xattrs", "inotify", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 6
categories: ["Technologie", "Forschung", "Betriebssysteme", "Dateisysteme"]
image: "/images/blog/nucleo-frontera-6.webp"
---

# Dateisysteme und VFS — Die Grenze des Kerns — VI

## Zusammenfassung

Dieser Teil untersucht das VFS und seine Objekte, die Pfadauflösung und ihre Ausbruchskontrollen, die klassische Mount-API und die neue deskriptorbasierte API, Mount-Namespaces und Propagation. Er prüft die Dateisystemfamilien (ext4, tmpfs, devfs/devpts, procfs, sysfs, cgroup2, Overlay, 9p, vfat), Konsistenz und Journaling bei Stromausfällen, Page Cache und Writeback, Berechtigungen, xattrs, Benachrichtigungen und Observability. Verglichen werden Ferrix, Ferrite, Rux, Zinnia, Asterinas und weitere Kernel (Snapshot 2026-12-18), mit einer abgegrenzten Fallstudie zu Kavrion (Stand 2026-12-20).

## 1. VFS-Objekte und Operationsvertrag

Das VFS trennt Namen von Speicher und koordiniert Pfadauflösung, Berechtigungen, gestapelte Mounts und `bind`, Page Cache, `mmap`, Locks (`flock`, POSIX/OFD), `fsync`/`sync`, `statfs` und Benachrichtigungen. Es bündelt ABI-Details (`statx`, `O_*`-Flags, `errno`, Dentry-Typen, `renameat2`, xattrs), sodass ein VFS-Fehler als Userspace-Inkompatibilität sichtbar wird.

| Objekt | Zuständigkeit |
|---|---|
| Superblock / Mount | gemountetes Dateisystem, Optionen, Identität und Lebenszyklus |
| Inode | Metadaten, Typ, Berechtigungen, Größe und Operationen |
| Dentry | Verzeichniseintrag und Cache der Namensauflösung |
| File | offene Instanz: Inode, Offset, Flags und Zugriffsmodus |
| Mount | Beziehung zwischen Mountpunkt, FS-Wurzel und Mount-Tabelle |
| Path | Ergebnis der Auflösung mit Schutz gegen Ausbrüche |

Linux und POSIX-Kernel verwenden Inode, Dentry, File und Superblock mit Deskriptortabellen; Handle-Modelle mit Rechten (Ferrix mit neun Objekten, Scarlet) verwenden gemeinsame Objekte zwischen ABIs wieder. Ferrix und vibeOS vereinheitlichen anonymen Speicher, Page Cache, shm und DMA in einem `Vmo`; Rux nutzt einen nahezu lock-freien Path Walk und negative Dentries; Zinnia organisiert das VFS modular.

## 2. Pfadauflösung und Sicherheit des Path Walk

Die Auflösung durchläuft den Pfad Komponente für Komponente, wendet `.` und `..` an, expandiert Symlinks mit Sprungzähler und überquert Mountpunkte. Längen- (4 KiB in der aktuellen Konfiguration von Kavrion, wie `PATH_MAX` in Linux) und Tiefengrenzen begrenzen Kosten und Rekursion. `O_NOFOLLOW` lehnt einen abschließenden Symlink ab, `O_PATH` liefert einen Deskriptor für Pfadoperationen ohne Öffnen der Datei und `openat2` akzeptiert `RESOLVE_*` (`BENEATH`, `IN_ROOT`, `NO_SYMLINKS`, `NO_MAGICLINKS`, `NO_XDEV`, `CACHED` in Linux), um die Auflösung einzugrenzen oder Sprünge zu verbieten. Ausbrüche aus `chroot` oder Namespace werden verifiziert, und magische Symlinks (`/proc/<pid>/ns/*`, `/proc/self/fd/*`) erfordern Sorgfalt mit `O_NOFOLLOW` und `readlink`.

Der Namenscache verbindet Leistung und Korrektheit. Rux nutzt einen nahezu lock-freien Path Walk mit typisierten Claims (`WalkClaim`) in Leser-Bänken pro CPU, Veröffentlichung einer anderen Bank durch Writer und verzögerte Freigabe; negative Dentries werden gegen die Generation des Elternverzeichnisses gespeichert. Kavrion unterhält einen `dir_cache` pro Mount (LRU mit 16.384 Einträgen, `Hit`/`Absent`), invalidiert bei `create`, `mkdir`, `unlink`, `rmdir`, `symlink`, `hard_link` und `rename`, und einen `inode_cache` mit `Weak<InodeSlot>`. Jede Mutation muss die betroffenen Einträge invalidieren; ein Fehler erzeugt intermittierende Fehler. Ferrite verwendet dcache und `epoll`-Callbacks; Zinnia fand Reibungen mit `dyn Trait`/vtables und innerer Mutabilität.

## 3. Mounts, neue API und Namespaces

Die klassische API basiert auf `mount(2)` und `umount2`: `bind` und rekursives `bind`, `remount`, `move`, *Overmount* und *Detach* mit `MNT_DETACH`; `pivot_root` und `chroot` ändern die Wurzel. Die neue API ersetzt Namen durch Deskriptoren: `fsopen` öffnet den Dateisystemkontext, `fsconfig` setzt Optionen, `fsmount` erzeugt einen losgelösten Mount, `move_mount` verbindet ihn mit dem Baum, und `open_tree`, `fspick` und `mount_setattr` klonen, wählen aus und ändern Attribute ohne Rennen mit dem Namen. systemd und Container verlangen mindestens `tmpfs`, `sysfs`, `proc`, `ext4`, `overlay` und `cgroup2` sowie `/proc/self/mountinfo` mit zu `statx` kohärenten IDs, Optionen und Propagation. Pseudo-Dateisysteme dürfen nicht auf nur-lesend gezwungen werden, wenn systemd schreiben muss; `statx` muss `STATX_ATTR_MOUNT_ROOT` und kohärente `st_dev`/`st_rdev` melden.

Mount-Namespaces (`unshare(CLONE_NEWNS)`, `setns`) isolieren den Baum pro Prozess und sind in `/proc/<pid>/ns/mnt` sichtbar; die Propagation `shared`, `slave`, `private` und `unbindable` ist fortgeschrittene Reife und liefert, wenn sie fehlt, einen ehrlichen Fehler. Ferrix entwarf Namespaces von Anfang an; Asterinas implementiert Propagation, neue API, overlayfs und virtio-fs mit xfstests. Kavrion deckt klassisches Mounten und `fsopen`/`fsconfig`/`fsmount`/`move_mount` ab, mit `open_tree`/`fspick`/`mount_setattr` je nach Code, echten mnt/UTS-Namespaces und dem Rest mit `EINVAL`/`ENOSYS`; `open_tree_attr` (467) ist harmlos nicht implementiert und die Propagation bleibt offen.

## 4. Dateisystemfamilien

| FS | Funktion | Anmerkungen und Vergleich |
|---|---|---|
| ext4 | Disk, optionales Journal | Extent Trees, xattrs/ACL, `fsync`; Ferrite und Rux mit JBD2; Rux mit htree und Checksums |
| tmpfs | Dateien im Speicher | shm, `/tmp`, `/run`; kohärent mit `mmap` und Writeback |
| devfs / devpts | Knoten und PTYs | `/dev` und UNIX98-PTYs; udev hängt von sysfs und `uevent` ab |
| procfs / sysfs | Kernel-Userspace-Schnittstelle | `/proc/<pid>`, `mountinfo`, `ns`; Busse, Klassen und `uevent` |
| cgroup2 | Steuerung und Buchhaltung | Kontrolldateien, Events, CPU-Buchhaltung |
| Overlay | RO + obere RW-Schicht | `copy-up`, Whiteouts, xattrs, Page-Cache-Kohärenz |
| 9p | Freigabe per virtio | Labor und Host, RO/RW |
| vfat | FAT32 für die ESP | Boot-Aktualisierungen |
| btrfs / LUKS | COW und Verschlüsselung | Ferrix btrfs RW in Ring 3; LUKS außerhalb des MVP |

Pseudo-Dateisysteme sind ABI-Oberfläche: udev, logind, NetworkManager und systemd lesen und schreiben sysfs, procfs und cgroup2, und ihre Attribute und Berechtigungen zählen so wie die eines Disk-FS. Overlay startet ein Live-System, ohne das Medium zu verändern (RO-Basis auf tmpfs/erofs/squashfs und beschreibbare obere Schicht), aber echte Persistenz erfordert ein beschreibbares Gerät und geprüfte Recovery; seine Tests sind Anlegen, Ändern und Löschen in der oberen Schicht, Umbenennen zwischen Schichten, Hardlinks, Berechtigungen, xattrs, verschachtelte Mounts und xfstests. vfat deckt die ESP und KBI-Aktualisierungen ab.

Ferrix demonstriert btrfs RW aus einem Ring-3-Disk-Treiber mit Log-Tree-Replay und `btrfs check` nach Hunderten von QEMU-Abbrüchen; Ferrite deckt ext4 mit JBD2, FAT32 und tmpfs/procfs/sysfs ab; Rux ext4 mit htree, Checksums und jbd2; Asterinas overlayfs und virtio-fs mit xfstests; DragonOS enthält FUSE.

## 5. Konsistenz, Journaling und ext4-ro

Journaling protokolliert Metadaten-Transaktionen in einem Log, bevor es sie anwendet, sodass nach einem Abbruch das Replay die bestätigten wiederherstellt und die unvollständigen verwirft; JBD2 ist der Mechanismus von ext4. Ohne Journal sind Metadaten-Schreibvorgänge nicht atomar und ein Power-Cut kann das FS inkonsistent hinterlassen: Das ist eine Umfangsentscheidung, keine Produktionseigenschaft. Haltbarkeit wird experimentell nachgewiesen: QEMU zu zufälligen Zeitpunkten während Schreibvorgängen beenden und `e2fsck` sowie das Mounten prüfen, `fsync` von Dateien und Verzeichnissen verifizieren, Atomarität und Sichtbarkeit von `rename` nach dem Abbruch prüfen und, wenn ein Journal vorhanden ist, das Replay testen. Externe Werkzeuge (`e2fsck`, `btrfs check`, `xfs_io`) dienen als unabhängiges Orakel.

Ferrite implementiert ext4 mit JBD2-Replay; Rux nutzt ext4 mit Extent Trees, htree, Checksums und jbd2 und unterzieht es xfstests; Ferrix nutzt btrfs mit Log-Tree-Replay und Verifikation mit `btrfs check` nach Hunderten von QEMU-Abbrüchen; Asterinas verwendet xfstests für overlayfs und virtio-fs. Kavrion trennt `libs/ext4-ro` ab, einen reinen, host-testbaren Parser (`readdir_inode(ino)`, begrenztes Lesen/Schreiben, ohne Kernel-Abhängigkeiten), der die Tests des ext4 RW nicht ersetzt; sein ext4 ohne Journal wird in der Fallstudie behandelt.

## 6. Page Cache, mmap und Writeback

Der Page Cache indexiert 4-KiB-Seiten nach `(Inode, Offset)` und dient `read`, `write`, `mmap`, `tmpfs` und Shared Memory. Ein Schreibvorgang in `tmpfs` oder in eine gemappte Datei muss für `read` und andere Mappings sichtbar sein, und `msync`/`munmap` müssen den Vertrag einhalten. DMA-Puffer oder Gerätemappings pinnen nicht rückforderbare Seiten; unter Druck werden saubere verworfen und schmutzige geschrieben oder zurückgehalten. Die Watermarks für schmutzige Schreibvorgänge und der Writeback verhindern die Speichererschöpfung, und die Metadaten-Caches (Dentries und Inodes) dominieren den Start auf Systemen mit Tausenden von Dateien: Ihre Invalidierung zählt ebenso wie ihre Trefferrate.

Ferrix und vibeOS vereinheitlichen anonymen Speicher, Page Cache, shm und DMA in einem `Vmo`: Ein Block-Treiber füllt dasselbe Objekt, das dem Page Cache dient, ohne Kopien. Rux unterhält einen globalen Page Cache mit LRU, Reverse Mappings, `kswapd`, Swap in PTEs, Huge Pages, OOM und Memory-Cgroup. In Kavrion nutzt der globale Page Cache LRU `BTreeSet<(last_used, Key)>` (`O(log n)`), 4096 Seiten (16 MiB) und Bypass für Lesezugriffe ≥128 KiB; `tmpfs` unterstützt `MAP_SHARED|PROT_WRITE` mit Pins, geteilten PTEs und Writeback bei `munmap`, Prozessende oder `msync`.

## 7. Berechtigungen, xattrs, Locks und Benachrichtigungen

Berechtigungen werden am Nutzungspunkt geprüft und nicht nur beim Öffnen: Lesen, Schreiben und Ausführen, Eigentümer/Gruppe/Andere, Capabilities, `setuid`/`setgid`, *Sticky Bit* und Mount-Flags (`ro`, `nosuid`, `nodev`, `noexec`, `nosymfollow`). xattrs (`getxattr`/`setxattr`/`listxattr`/`removexattr`) transportieren `security.capability` für File Capabilities und POSIX-ACL; udev und logind hängen davon ab, dass ACL und xattrs an den genutzten Punkten vollständig sind. Locks (`flock`, POSIX/OFD) benötigen einen stabilen Inode-Schlüssel für nicht reguläre Dateien (`/dev/console`, FIFOs, chardevs), und ein mit `O_RDWR` geöffneter FIFO (`PipeDual`) ist für `dm-event` erforderlich.

Benachrichtigungen stützen sich auf echtes `inotify`, mit Schlüssel `(fs_id, ino)` und Semantik für `CLOSE_WRITE`, `MOVED_FROM`/`MOVED_TO`, `DELETE_SELF` und `IGNORED`, genutzt von Editoren, Dateimanagern und udev-Alternativen. `cgroup2` synthetisiert `IN_MODIFY` bei Änderungen an `procs`, `threads` und `freeze` sowie `DELETE_SELF`/`IGNORED` bei `rmdir`; `fanotify` bleibt außerhalb des MVP. Die Integration mit `poll`/`epoll` muss aufwecken, wenn ein Ereignis eintrifft, das Ende geschlossen wird oder die Ressource sich ändert.

## 8. Observability, Tests und Lücken

Observability beginnt in den seriellen Kernel-Logs (`kernel: enosys`, `panic`, `oops`, `I/O error`, `corrupt`, `failed`) und setzt sich im Gast mit `mount`, `findmnt`, `df`, `stat`, `lsattr`, `getfattr`, `fsck.ext4` (nur offline), `dmesg` und `journalctl -k` fort. Host-Tests decken Parser, Extents, Checksums und On-Disk-Strukturen ab (`cargo test -p kernel-fs --offline`, `cargo test -p ext4-ro --offline`); die Smokes decken `fsmeta`, `9p`, `nvme`, `virtio`, Partitionen, Persistenz, Overlay, `filemap` und PTY ab. Die nächste Stufe ist Tracing (tracefs, kallsyms, kprobes, sysrq, wchan, Lockup-Detektoren) und On-Disk-Fuzzing.

Die typischen Lücken sind differenzielle Suiten (`xfstests`, FS-LTP), Power-Cut- und kontrollierte Korruptionstests, vollständige Propagation und neue API, vollständige ACL/xattrs, vfat zur Laufzeit sowie feine Reclaim-, Swap- und Buchhaltungspolitiken.

## 9. Fallstudie: Kavrion und X

| FS | Status | Anmerkungen |
|---|---|---|
| ext4 | RW, ohne Journal | Extent Trees, Symlinks, xattrs/ACL/`security.capability`, `fsync`/`statfs`, `mknod`; Persistenz in QEMU verifiziert |
| tmpfs | RW | beschreibbares `MAP_SHARED` mit Pins und geteilten PTEs, Writeback bei `munmap`/Prozessende/`msync`, ohne festes Limit von 64 MiB |
| devfs / devpts | RW | Block-/Zeichenknoten, Symlinks, `/dev/tty0`, `/dev/null`, `/dev/zero`, `/dev/random`; UNIX98-PTYs |
| procfs / sysfs | dynamisch | `/proc/<pid>`, `self`, `fdinfo`, `maps`, `mountinfo`, `ns`, `sys/kernel`; Busse/Klassen, `uevent` und cgroup2-Hooks |
| cgroup2 | teilweise/ausgereift | Kontrolldateien, synthetisches `cgroup.events`, CPU-Buchhaltung; Stats und Controller in Entwicklung |
| Overlay | verfügbar | Persistenz und Live; Tests für copy-up, Whiteouts und xattrs fehlen |
| 9p (virtio) | RO/RW | Client über virtio; Labor und Host |
| vfat | Treiber für ESP | kein Mount zur Laufzeit im historischen Kernel |
| btrfs / LUKS | außerhalb des MVP | nicht versprechen ohne Design und Crash-Tests |

Das ext4 von Kavrion ist die Wurzel des MVP und funktioniert ohne Journal; es bewahrt uid/gid/mode/times/nlink, xattrs/ACL/`security.capability`, `mknod`, `fsync`/`sync` und `statfs`, mit in QEMU verifizierter Persistenz. Es nutzt `dir_cache` LRU mit 16.384 Einträgen (`Hit`/`Absent`), invalidiert bei `create`, `mkdir`, `unlink`, `rmdir`, `symlink`, `hard_link` und `rename`, `inode_cache` mit `Weak<InodeSlot>`, `MountContext` in `inode.rs`, Read-Ahead von 8 Blöcken (32 KiB) und Block Cache von 2 MiB. Seine lokalen Messungen senkten `stat /usr/bin/ls` von 1,004 auf 0,068 ms und `scandir+stat /usr/bin` von 1.365,6 auf 186,7 ms. Overlay wird für Persistenz und Live genutzt (schreibgeschützte Basis und beschreibbare obere Schicht), mit copy-up, Whiteouts, xattrs und Page-Cache-Kohärenz als zu testenden Bereichen; auf tmpfs/erofs/squashfs startet es, ohne das Medium zu verändern, aber echte Persistenz benötigt ein beschreibbares Gerät und geprüfte Recovery.

Erklärte Lücken: (1) ext4 mit JBD2-Journal oder Recovery-Politik; (2) lokale FS-xfstests/LTP für VFS, ext4, Overlay, tmpfs und xattrs; (3) Power-Cut- und kontrollierte Korruptionstests; (4) Mount-Propagation und vollständige neue API (`open_tree`, `move_mount`, `mount_setattr`); (5) vollständige ACL/xattr für udev/logind/journald; (6) FAT32/vfat zur Laufzeit für `x kernel list` und KBI-Aktualisierungen; (7) feines Reclaim, Swap und Speicher-Buchhaltung.

## Schlussfolgerungen

VFS und Dateisysteme konzentrieren einen Großteil der beobachtbaren Kompatibilität: ausbruchssichere Pfade, Mounts mit präziser Semantik, Kohärenz zwischen Page Cache, `mmap` und Writeback, Berechtigungen am Nutzungspunkt und echte Benachrichtigungen. Haltbarkeit wird mit Journaling und Power-Cut-Tests nachgewiesen, nicht mit der Anwesenheit eines Dateisystems in der Support-Tabelle; Ferrix, Ferrite, Rux und Asterinas veranschaulichen unterschiedliche Ebenen dieser Evidenz. In Kavrion markieren ext4 ohne Journal, Overlay ohne copy-up-Tests, unvollständige Mount-API sowie Lücken bei xattrs und Reclaim einen funktionalen MVP, der noch keine Produktionshaltbarkeit verspricht.

---

*Serie «Die Grenze des Kerns»: [Index](../introduccion-y-metodo/) · vorheriger: [Sicherheit und Isolierung — Die Grenze des Kerns — V](../seguridad-y-aislamiento/) · nächster: [Netzwerk, Treiber und Hardware — Die Grenze des Kerns — VII](../red-drivers-y-hardware/).*
