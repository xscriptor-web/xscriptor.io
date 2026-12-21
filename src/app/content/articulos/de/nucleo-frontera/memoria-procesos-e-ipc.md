---
title: "Speicher, Prozesse und IPC — Die Grenze des Kerns — IV"
description: "Studie über physischen und virtuellen Speicher, Page Cache und Writeback, Prozesse, Signale, Planung, Synchronisation, IPC und Namespaces in Kerneln; Schutzmechanismen, Grenzen und der Fall Kavrion."
keywords: ["Speicherverwaltung", "Paging", "Page Cache", "Prozesse und Threads", "Signale", "CPU-Planung", "futex", "epoll", "AF_UNIX", "Namespaces", "cgroups", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 4
categories: ["Technologie", "Forschung", "Betriebssysteme", "Speicher"]
image: "/images/blog/nucleo-frontera-4.webp"
---

# Speicher, Prozesse und IPC — Die Grenze des Kerns — IV

## Zusammenfassung

Dieser Teil behandelt die Subsysteme, die die Ausführung von Prozessen tragen: physische und virtuelle Allocatoren, Seitentabellen, VMAs, Page Cache, Writeback und Speicherdruck; Schutzmechanismen wie W^X, SMEP/SMAP/UMIP, Guard Pages, wiederherstellbare Fehler und KASLR/ASLR; Prozess- und Thread-Erzeugung, ELF-Laden, Signale und `siginfo`; Planung, Synchronisation und IPC mit ihren Semantikregeln; sowie Namespaces, cgroups und Sandbox. Verglichen werden Ferrite, Rux, Ferrix, Zinnia, Moss und andere Kernel, und der Fall Kavrion wird mit seinen Grenzen und beobachteten Werten abgegrenzt. Externe Daten: Snapshot 2026-12-18; Kavrion: Stand 2026-12-20.

## 1. Physischer Speicher: früher Allocator, Frames und Heap

Der frühe Allocator reserviert Seiten für Tabellen, Stacks und minimale Strukturen mit Bump- oder physischen Listen und wird freigegeben, sobald der Frame-Allocator in Betrieb geht. Dieser arbeitet auf 4-KiB-Seiten und Blöcken höherer Ordnung: Der Buddy-Algorithmus teilt und verschmilzt zusammenhängende Blöcke, mit Listen nach Ordnung und Zone (`DMA32` und `NORMAL` unter x86_64 mit hohem Speicher). Per-CPU-Seiten reduzieren die Lock-Konkurrenz; Rux kombiniert Buddy, `pagesets` pro CPU und Zuweisung nach Zonen, und Ferrite und Ferrix verwenden Buddy mit Heap.

Auf den Frames wird der Kernel-Heap mit Slab/Slub-ähnlichen Caches nach Größe oder Typ aufgebaut. Zuweisungen müssen fehlbar sein: Ein Speicherfehler auf einem Kernel-Pfad propagiert einen typisierten Fehler und löst keine Panik aus. Rux ergänzt Slab mit `magazine` und dokumentiert 16-KiB-Stacks mit Guard Page; Asterinas konzentriert den skalierbaren Speicher in `CortenMM`. Große Objekte benötigen einen kontrollierten Heap: Die Kernel-Stacks von Zinnia erreichten ≥28 KiB und bis zu 128 KiB im Debug-Build, was das Risiko großer Stacks veranschaulicht.

## 2. Virtueller Speicher: Tabellen, VMAs und Page Cache

Jeder Prozess besitzt einen Adressraum, der unter x86_64 durch vierstufige Tabellen (PML4, PDPT, PD und PT) übersetzt wird, mit großen Seiten von 2 MiB oder 1 GiB, wo es sich lohnt. Der Kernel teilt seine eigene obere Hälfte oder einen Direct Map, und jedes User-Mapping wird durch ein VMA beschrieben, das Bereich, Rechte, Backing und Wachstumspolitik festlegt. `brk`, `mmap`, `munmap`, `mprotect`, `mremap` und `madvise` verändern diese Menge; Ferrite organisiert die VMAs in einem B-Baum.

Der Speicher wird bei Bedarf zugewiesen: Der erste Zugriff löst einen Page Fault aus, der den Frame installiert, und Copy-on-Write bei `fork` teilt Seiten nur lesend, bis ein Schreibzugriff sie trennt. Refcounts und Pins müssen exakt sein: Eine Seite, die gemappt, für DMA gepinnt oder in den Page Cache eingebunden ist, darf im Gebrauch nicht zurückgefordert werden. Ferrix und vibeOS vereinheitlichen anonymen Speicher, Page Cache, Shared Memory und DMA-Puffer in einem `Vmo`-Objekt; Rux pflegt einen globalen Page Cache mit Reverse Mappings, `kswapd`, Swap in PTEs, Huge Pages, OOM und Memory-Cgroup. Ein falscher Pin korrumpiert still `mmap`, Page Cache und DMA.

## 3. Speicherschutz und wiederherstellbare Fehler

Die Basispolitik ist W^X: Eine Seite darf nicht gleichzeitig beschreibbar und ausführbar sein, außer bei einem JIT, der den Rechtewechsel in privatem anonymem Speicher explizit verwaltet. Der Direct Map wird nicht ausführbar gemappt, der Kernel-Text ist nur lesbar und ausführbar, und die Daten sind nur lesbar oder nicht ausführbar. SMEP, SMAP, UMIP und NX verhindern, dass der Kernel Userspace-Speicher außerhalb der Kopierroutinen ausführt oder liest, die Bereich und Überlauf validieren. Guard Pages trennen Kernel-Stacks und kritische Mappings.

Ein Fehler bei einer Kopie von oder nach Userspace muss dem Prozess `-EFAULT` zurückgeben und niemals den Kernel zum Absturz bringen; das ist das Gegenstück dazu, Userspace-Zeigern nicht zu vertrauen. KASLR und ASLR zählen nur, wenn sie aktiv und gegen den gültigen Code verifiziert sind, nicht aufgrund alter Dokumentation. Ferrix dokumentiert eine *Higher-Half*-VM mit W^X und OchraOS legt KASLR und W^X als explizite Ziele fest; es sind Kontrollen, die überprüft werden.

## 4. Page Cache, Writeback und Konsistenz

Der Page Cache indexiert 4-KiB-Seiten nach `(Inode, Offset)` und dient Lesezugriffen, `mmap`, `tmpfs` und Shared Memory. Eine globale LRU mit Bypass für große Lesezugriffe entlastet das Streaming, und die Watermarks für Dirty Pages aktivieren Writeback, um den Speicher nicht zu erschöpfen. Ein beschreibbares, gemeinsam genutztes `tmpfs` benötigt Writeback bei `munmap`, Prozessende oder `msync`; die Konsistenz zwischen `read`, `write`, `mmap` und `fsync` ist ein Userspace-Vertrag.

Unter Druck verdrängt Reclaim saubere Seiten, schreibt schmutzige und greift, falls vorhanden, auf Swap zurück; der OOM Killer greift ein, wenn es keinen Ausweg gibt. Rux integriert kswapd, Swap und OOM; Ferrite und Ferrix unterhalten einfaches Reclaim und priorisieren Dateisysteme mit Replay. Die Haltbarkeit hängt vom Dateisystem ab: Ferrite verwendet ext4 mit JBD2-Replay, Ferrix btrfs mit Log Tree und `btrfs check` nach Stromausfällen, und Rux ext4 mit Checksums und jbd2. Ein ext4 ohne Journal hinterlässt bei Power-Cut potenziell inkonsistente Metadaten; Haltbarkeit zu versprechen erfordert ein Journal oder eine geprüfte Recovery-Politik.

## 5. Prozesse, Threads, ELF und Signale

Ein Prozess vereint Adressraum, Deskriptortabelle und Credentials; Threads teilen diese Ressourcen je nach `clone` ganz oder teilweise. `clone`/`clone3` akzeptieren `CLONE_VM`, `CLONE_FILES`, `CLONE_THREAD`, `CLONE_SIGHAND` und weitere Flags, mit `pidfd`; `fork`, `vfork`, `execve`, `wait4`/`waitid` (einschließlich `P_PIDFD`) schließen den Zyklus ab. TLS nutzt die Segmentbasis des Threads, und Credentials und Prioritäten können pro Prozess oder pro Thread gelten.
`execve` ersetzt das Image: statisches ELF64, PIE und Static-PIE (`ET_DYN` mit Bias), dynamisch mit `PT_INTERP`, vollständigem `auxv` und ausgerichtetem initialem Stack. Standard- und Echtzeitsignale nutzen `siginfo`, `SA_SIGINFO`, `SA_ONSTACK`, `SA_RESTART`, Alternativ-Stack, `rt_sigreturn`, `rt_sigqueueinfo`/`rt_tgsigqueueinfo`, `alarm`, `setitimer` und `signalfd`. Masken und Pending-Signale sind pro Thread; `/proc/<pid>/status` muss echte `SigPnd`, `ShdPnd`, `SigBlk`, `SigIgn` und `SigCgt` veröffentlichen, von denen systemd, journald, udev und NetworkManager abhängen. Die Zustellung wird per UID und Capabilities autorisiert, und ein Signal unterbricht eine blockierende Syscall mit `EINTR` oder startet sie gemäß `SA_RESTART` neu.

## 6. Planung, Zeit und Synchronisation

Ohne Präemption blockiert eine Schleife im Userspace die Maschine. Ein allgemeiner Scheduler kombiniert Klassen: Stop, Deadline (EDF/CBS) für Fristen, Echtzeit FIFO/RR, Fair nach Art EEVDF oder CFS und Idle. Rux verwendet eine globale Queue mit fünf Klassen ohne Migration; Ferrite verwendet Run Queues pro CPU mit Work Stealing, Tickless und hybrider P/E-Topologie; Ferrix verteilt die Domänen Throughput, SoftRt und HardRt, mit Wechsel am Quieszenzpunkt und Stealing nur in Throughput; Moss bringt EEVDF auf UP und SMP mit IPIs.

In SMP sind Run Queues, Balancing, Affinität, Migration, Reschedule-IPIs und TLB Shootdown nötig; ohne diese Teile verhält sich ein als SMP bezeichnetes Design unter Last wie UP. Die Synchronisation unterscheidet Spinlocks für kurze Abschnitte, Mutexe und Semaphoren für blockierbare Pfade, `futex` mit Prioritätsvererbung sowie RCU oder Seqlocks für häufige Lesezugriffe. Rux kodiert Lock-Schlüssel, typisierte Timer und Per-CPU in Typen; Ferrite verwendet lockdep zur Laufzeit; Moss verhindert per Typen, einen Spinlock über `.await` hinweg zu halten; Loom und SPIN modellieren Primitive.

Die Bewertung misst `pick`-Latenz, Runqueue-Lock-Halterdauer, Kontextwechsel, Wakeup-Latenz und `cyclictest` p99 mit 1, 4, 8 oder 24 CPUs. Als gemessene Referenz veröffentlicht Rux `pick` von 89–98 ns, Lock-Halterdauer von 241–273 ns und Kontextwechsel von 1,23 µs; fremde Zahlen dienen dazu, die eigene Messung zu entwerfen. Die Zeit stützt sich auf kalibrierten TSC, HPET oder LAPIC, mit Deadline-Timern und echtem `nanosleep`.

## 7. IPC und Wartemechanismen

| Mechanismus | Zentrale Semantik | Häufige Fehler |
|---|---|---|
| Pipes und FIFOs | `pipe2`, `O_NONBLOCK`, `O_RDWR`; EOF, `EPIPE` | Das Aufwecken beim Schließen des anderen Endes versäumen; `O_RDWR` für `dm-event` vergessen |
| `futex` | Warten und Aufwecken, PI, robuste Liste | Wakeup-Verlust oder falsch behandelte Spurious Wakes; Basis von glibc und Compositors |
| `eventfd`, `timerfd`, `signalfd` | Zähler, Frist und Maske integriert mit `poll`/`epoll` | Erforderlich für libwayland, GLib, systemd und Qt |
| `epoll`/`poll` | Level und Edge (`EPOLLET`, `EPOLLONESHOT`) | Zu häufiges Aufwecken durch fremde Aktivität; kein Aufwecken bei Signal oder Schließen |
| `memfd_create` | Anonymer Shared Memory mit Sealing | Oberflächliches Sealing; genutzt von `wl_shm` und D-Bus |
| AF_UNIX | Stream, Datagramm, Seqpacket, abstrakte Sockets | `SCM_RIGHTS` muss das echte Objekt teilen, nicht die Nummer duplizieren |
| Netlink | `ROUTE`, `GENERIC`, uevent; ACK und Dumps | Falsche `nlmsg_pid` und Padding brechen iproute2 |

Die Completions blockierender Operationen müssen der logischen Ressource zugeordnet werden — dem Leader der Thread-Gruppe — und nicht dem aufrufenden Thread; von dieser Invariante hängen `poll`, `epoll` und die Deadlines ab. In AF_UNIX sind `SO_PASSCRED`, `SO_PEERCRED` und `SO_PASSPIDFD` kritisch für D-Bus und systemd, und `SIOCOUTQ` darf nicht `ENOTTY` zurückgeben. Duplizierte Deskriptoren teilen das zugrunde liegende Objekt; `SCM_RIGHTS` überträgt eine Referenz auf dieses Objekt, sodass das Schließen des Senders den empfangenen Deskriptor nicht ungültig macht.

## 8. Namespaces, cgroups und Sandbox

Namespaces isolieren Sichten auf das System: Mount, UTS, PID, Netzwerk, IPC, User, Cgroup und Zeit, sichtbar in `/proc/<pid>/ns/*` und handhabbar mit `unshare`/`setns`. Der Mount-Namespace verwaltet Propagation; der PID-Namespace macht seinen init zum Reaper; der Netzwerk-Namespace liefert Interfaces und veth; der User-Namespace mappt UID und GID. cgroup2 vereinheitlicht die Hierarchie in Controllern für CPU, Speicher, PIDs und I/O, mit Kontrolldateien und Delegation. Eine Änderung an `procs`, `threads` oder `freeze` emittiert synthetisches `IN_MODIFY`, und `rmdir` erzeugt `DELETE_SELF`/`IGNORED`.

Die Sandbox kombiniert seccomp BPF, Capabilities und `securebits`, File Capabilities, VFS-Permissions (`noexec`, `nodev`, `nosymfollow`), `openat2` mit `RESOLVE_*`, chroot und Geräteisolierung per IOMMU. Die Lehre aus Ferrix ist, Namespaces von Anfang an zu entwerfen; globale Tabellen ohne diesen Plan hinzuzufügen zwingt dazu, sie später nachzuverfolgen. Rux integriert die Memory-Cgroup und DragonOS deckt Namespaces, netns und veth ab, während Asterinas Overlay und virtio-fs mit xfstests validiert.

## 9. Fallstudie: Kavrion, Grenzen und beobachtete Werte

Kavrion dokumentiert explizite Grenzen pro Prozess und Objekt, überprüft gegen den gültigen Code, weil die alte Dokumentation abweicht:

| Parameter | Aktueller oder dokumentierter Wert |
|---|---|
| Hohe Userspace-Region | 1 GiB im aktuellen Code (alte Dokumentation: 256 MiB) |
| `MAX_VMAS` | 1024 (alte Dokumentation: 256) |
| Prozesse und Deskriptoren | 2048 Prozesse; 4096 Deskriptoren pro Prozess |
| Pfadlänge | 4 KiB |
| UEFI-Heap | 512 MiB in der jüngeren Entwicklung (ursprüngliches Design: feste Arena von 64 MiB) |
| Globaler Page Cache | 4096 Seiten = 16 MiB standardmäßig; Bypass für Lesezugriffe ≥128 KiB |
| ext4-Caches | `dir_cache` LRU mit 16.384 Einträgen; Read-Ahead von 8 Blöcken/32 KiB; Block Cache von 2 MiB |

Der physische Speicher verwendet Buddy mit Ordnungen 0..10 (4 KiB..4 MiB), Zonen `DMA32`/`NORMAL` und Slab/Slub-ähnlichen Heap mit fehlbaren Zuweisungen; der virtuelle nutzt vierstufige Tabellen mit Huge Pages von 2 MiB/1 GiB, VMAs mit Rechten, COW und Demand Paging. Der globale Page Cache nutzt LRU mit `BTreeSet<(last_used, Key)>` zu Kosten von `O(log n)`; `tmpfs` unterstützt `MAP_SHARED|PROT_WRITE` mit Pins, geteilten PTEs und Writeback bei `munmap`, Prozessende oder `msync`. Das `brk`-Shrinking gibt vollständig freie Seiten frei, eine notwendige Korrektur nach einem Fall von Heap-Korruption in PID 1, und `mremap` deckt die Abhängigkeit von Mesa und LLVM ab. Schutzmechanismen: W^X, nicht ausführbarer Direct Map, SMEP/SMAP/UMIP/NX, Guard Pages und wiederherstellbare Fehler; KASLR/ASLR gegen den Code zu prüfen. Reclaim und OOM sind grundlegend; Swap und fortgeschrittene Politiken bleiben außerhalb des MVP.

Der historische Fokus des Schedulers ist UP (`-smp 1`) mit präemptiver Fair-Planung; die Basis unterstützt SMP und APs, aber ein ausgereifter Multi-CPU-Scheduler, IPIs, TLB Shootdown und RCU bleiben als Schuld bestehen. TSC wird gegen PIT kalibriert und ist mit deaktivierten Interrupts lesbar, mit LAPIC-Kalibrierung sowie echten POSIX-Timern und `nanosleep`. Als Referenz wurde `getpid` mit ~0,66 µs in QEMU gemessen gegenüber einem Ziel von <1 µs, und `cyclictest` p99 <1 ms in QEMU ist ein Designziel. Ausstehende Console-Operationen, `poll`/`epoll` und Deadlines werden über den Slot des Gruppen-Leaders indexiert (`resource_slot_for`): Sie dem aufrufenden Thread zuzuordnen verursachte Abstürze von GLib und NetworkManager sowie falsche `POLLNVAL`. Änderungen an `process/pending/{complete,deadline}.rs` erfordern Regressionstests. `PipeDual` deckt `O_RDWR` für `dm-event` ab; `signalfd`, `eventfd`, `timerfd`, `epoll`, `memfd` und AF_UNIX tragen den Sitzungs-Stack.

Bei Namespaces sind Mount und UTS real und in `/proc/<pid>/ns/{mnt,uts}` sichtbar; der Rest gibt ehrlich `EINVAL`/`ENOSYS` zurück, bis ein realer Bedarf besteht. cgroup2 liegt in `kernel-fs/src/cgroup2`, mit Dateien, `cgroup.events` (synthetisches `IN_MODIFY`, `DELETE_SELF`/`IGNORED`) und CPU-Buchhaltung. Die Sandbox nutzt seccomp BPF, File Capabilities, Ambient, Securebits, VFS-Permissions und `openat2`; PID-, User-, Netzwerk- und IPC-Namespaces, `ptrace` und starke Isolierung bleiben außerhalb des Minimums. ext4 ohne Journal hinterlässt ein Power-Cut-Risiko, das geprüft werden muss, bevor Haltbarkeit versprochen wird.

## Schlussfolgerungen

Speicher, Prozesse und IPC hängen von Invarianten ab: exakten Pins und Refcounts, einem zu `mmap` und Writeback kohärenten Page Cache, Signalen mit echtem Zustand, präemptiver Planung mit Run Queues und IPIs sowie an die Ressource gebundenen Wartevorgängen. Schutzmechanismen zählen nur, wenn sie verifiziert werden, und die Konsistenz hängt von Journaling und Abbruchtests ab. Der Vergleich zeigt unterschiedliche Lösungen — globale Queue versus Run Queues, zeitliche Domänen, vereinheitlichtes `Vmo`, Async — und keine ersetzt die Messung von Latenzen und den Stress mit mehreren CPUs. In Kavrion hinterlassen der UP-Fokus, die partiellen Namespaces und das Fehlen von Journal oder Swap ausdrückliche Schuld bei Nebenläufigkeit, Skalierung und Haltbarkeit.

---

*Serie «Die Grenze des Kerns»: [Index](../introduccion-y-metodo/) · vorheriger: [ABI, Syscalls und Kompatibilität — Die Grenze des Kerns — III](../abi-syscalls-y-compatibilidad/) · nächster: [Sicherheit und Isolierung — Die Grenze des Kerns — V](../seguridad-y-aislamiento/).*
