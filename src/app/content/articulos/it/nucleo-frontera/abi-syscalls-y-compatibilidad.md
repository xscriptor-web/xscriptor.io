---
title: "ABI, syscall e compatibilità — La frontiera del nucleo — III"
description: "Analisi dell'ABI di userspace rispetto alla KABI, del contratto Linux x86_64 —syscall, strutture, errno, ioctl, vDSO ed ELF—, dei livelli L0–L6, della politica di ENOSYS e della verifica differenziale."
keywords: ["ABI di userspace", "KABI", "syscall Linux x86_64", "compatibilità Linux", "livelli L0–L6", "ENOSYS", "vDSO", "ELF", "LTP", "test differenziali", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 3
categories: ["Tecnologia", "Ricerca", "Sistemi operativi", "ABI e compatibilità"]
image: "/images/blog/nucleo-frontera-3.webp"
---

# ABI, syscall e compatibilità — La frontiera del nucleo — III

## Riassunto

Questa parte separa l'ABI di userspace dalla KABI interna e scompone il contratto Linux x86_64 nei suoi elementi osservabili: numerazione delle syscall, convenzione di chiamata, strutture `#[repr(C)]`, `errno`, flag, `ioctl`, segnali, `futex`, pseudo-filesystem, netlink ed ELF. Si rivedono i livelli di maturità L0–L6, la politica degli errori onesti e la registrazione delle divergenze, l'identità visibile rispetto a quella di compatibilità, la superficie di chiamate per aree e i metodi di verifica; si confrontano le strategie di Rux, Ferrite, Zinnia, justOS, Scarlet, Asterinas e Ferrix, e si circoscrive il caso di Kavrion. Dati esterni: istantanea 2026-12-18; Kavrion: taglio 2026-12-20.

## 1. ABI di userspace e KABI: due contratti distinti

Un kernel può eseguire binari Linux senza condividere codice con Linux. Ciò che userspace osserva —numeri di chiamata, convenzione dei registri, layout delle strutture, codici di errore, semantica dei flag ed effetti collaterali— costituisce l'ABI di userspace. La KABI è il contratto interno di Linux: organizzazione delle sue strutture, simboli esportati e formato dei moduli `.ko`. La prima è stabile e osservabile; la seconda cambia tra versioni e obbliga a emulare un modello di kernel altrui, con il suo modello di memoria, lock e dispositivi.

| Strategia | Cosa fa | Esempi | Rischio principale |
|---|---|---|---|
| Reimplementazione diretta delle syscall | Implementa l'interfaccia Linux nativa su oggetti propri | Ferrite, Rux, Asterinas, Kavrion | Superficie ampia e semantica con sfumature |
| Traduzione in oggetti nativi | Ogni chiamata Linux si traduce in primitive proprie | justOS, Scarlet | Doppio modello mentale; flag ed errori |
| Strato di personalità | Modulo ABI separato dal nucleo | Scarlet (`abi-*`) | Più test e limiti tra strati |
| ABI come specifica generata | Tabelle derivate da fonti Linux e oracolo differenziale | rukernel (design) | Dipendenza dalla fonte e copertura incompleta |
| Libc propria e port | Costruisce un userland proprio | Ferrix (`ferrousli`), Redox (`relibc`) | Non esegue l'ecosistema binario esistente senza lavoro extra |

La compatibilità si misura eseguendo programmi reali come glibc, bash, coreutils, systemd, NetworkManager, xpm, Mesa e compositor; il desktop esercita combinazioni di flag, errori e stati che compaiono solo sotto carico reale.

## 2. Elementi del contratto Linux x86_64

Il contratto si scompone in pezzi verificabili:

- **Numerazione e dispatch.** Ogni syscall ha un numero fisso per architettura; in x86_64 le tabelle di Rux si appoggiano ad `asm-generic`. La tabella deve coincidere con quella del sistema che ha compilato il binario, senza riutilizzare numeri per semantiche diverse.
- **Convenzione di chiamata.** Il numero viaggia in `rax`; gli argomenti, in `rdi`, `rsi`, `rdx`, `r10`, `r8` e `r9`; il ritorno, in `rax`. Le chiamate si invocano con `syscall` e ritornano tramite `sysret`. Un errore si comunica come valore negativo dell'intervallo `-4095..-1`, non come un flag separato.
- **Strutture.** Le strutture condivise usano `#[repr(C)]` e si confrontano con `size_of`/`offset_of` rispetto alla definizione di Linux x86_64. UAPI tipizzata e un'unica conversione di `errno` interno in ritorno negativo (pattern di Ferrite e Rux) evitano divergenze silenziose con glibc e systemd.
- **Errori e flag.** `EINTR`, `EAGAIN`, `EEXIST`, `ENOTTY` o `EINVAL` fanno parte del contratto osservabile. Flag come `O_CLOEXEC`, `O_NONBLOCK`, `SA_RESTART`, `CLONE_*`, `SO_*`, `RESOLVE_*`, `EPOLLET` e `EPOLLONESHOT` cambiano il comportamento e non possono essere ignorati.
- **`ioctl`.** Ogni richiesta è un numero codificato; un codice sconosciuto deve restituire `ENOTTY` e non un successo o un errore generico. Un caso concreto è `SIOCOUTQ`, il cui `ENOTTY` dbus-broker interpreta come fatale.
- **Segnali e `futex`.** Consegna, blocco, sospensione, `siginfo`, stack alternativo e ritorno dal gestore sono contratto; `futex` è la base di pthread e dei compositor.
- **Pseudo-filesystem e netlink.** `/proc` e `/sys` sono testo con formato consumato da systemd, udev e NetworkManager; netlink esige ACK, `nlmsg_pid` e tolleranza al padding. Il loader ELF completa il quadro.

## 3. Livelli di compatibilità L0–L6

Per ordinare il progresso si impiega una scala di maturità basata sul software che il kernel è capace di eseguire. Ogni livello aggiunge interfaccia e semantica; i salti non sono intercambiabili.

| Livello | Obiettivo | Cosa dimostra |
|---|---|---|
| L0 | `busybox` statico | Syscall base, loader ELF, initramfs |
| L1 | `bash` e coreutils con glibc | TLS, vDSO, segnali, `statx`, `/proc` |
| L2 | gestore di pacchetti e rete | Filesystem reale, xattr, socket, TLS, GPG |
| L3 | systemd come PID 1 | cgroup, namespace, netlink, nuova API di mount |
| L4 | desktop | DRM/KMS, input, Wayland/X11, Mesa software |
| L5 | GPU accelerata | Driver reale, firmware, render node |
| L6 | moduli Linux/NVIDIA | KABI Linux, fuori dalla portata della maggioranza |

L'evidenza comparata si adatta alla scala: KontsnorOS esegue Arch/Alpine con 150+ syscall e framebuffer, e FluOS copre binari musl statici con ~100 chiamate; Zinnia, Ferrite, Rux e Ferrix documentano sessioni Wayland o X11 (L4); L5 esige driver GPU con firmware, come il motore Gen9 di Nyx o la pila NVIDIA opzionale di Ferrite; L6 implica caricare moduli di Linux, cosa che la maggior parte dei kernel Rust non assume.

## 4. Politica degli errori, divergenze e identità

La politica degli errori segue tre regole: restituire `-ENOSYS` per ciò che non è implementato, mai un falso successo; distinguere uno stub corretto da un'approssimazione pericolosa; e classificare ogni `ENOSYS` osservato nei log tra implementare, sostituire con lo stub adeguato o documentare come benigno. Ogni divergenza deliberata rispetto a Linux si registra con motivo, impatto, test interessati e data. Rux mantiene 38 voci di questo tipo come memoria istituzionale della compatibilità.

L'identità si separa in due strati. Lo strato di compatibilità è consumato da libc, systemd e script: `uname(2)` con `SYSNAME=Linux`, `/proc/version` e `/proc/sys/kernel/{ostype,osrelease,version}`. Lo strato di distribuzione —`/etc/os-release`, `/usr/lib/os-release`, `/etc/issue`, MOTD e login— presenta il marchio proprio. Falsificare una versione di Linux per nascondere avvisi di systemd, come il taint `old-kernel` che provoca una versione `0.1.0`, rompe la fiducia dell'identità; la cosa corretta è documentare l'eccezione e mantenere l'avviso.

| Fonte | Consumatore tipico | Strato |
|---|---|---|
| `uname(2)` | libc, systemd, script | ABI del kernel |
| `/proc/version`, `/proc/sys/kernel/*` | utilità di userspace | ABI del kernel |
| `/etc/os-release`, `/usr/lib/os-release` | login, strumenti di distribuzione | Distribuzione |
| `/etc/issue`, MOTD | console di accesso | Presentazione |

## 5. Superficie delle syscall per aree

| Area | Chiamate rappresentative | Esigenza semantica |
|---|---|---|
| Processi, thread e segnali | `clone`/`clone3`, `fork`, `vfork`, `execve`, `wait4`/`waitid`, `pidfd`, `rt_sig*`, `signalfd` | Flag `CLONE_*`, ereditarietà, `siginfo`, `SA_RESTART` |
| Memoria | `brk`, `mmap`, `munmap`, `mprotect`, `mremap`, `madvise`, `msync`, `memfd_create` | COW, demand paging, sealing, coerenza |
| File e mount | `openat`, `openat2`, `statx`, `getdents64`, `*at`, xattr, `fsopen`/`fsconfig`/`fsmount`/`move_mount` | Risoluzione, permessi, atomicità |
| Rete e IPC | `socket`, `AF_UNIX`, `AF_INET`, `AF_NETLINK`, `sendmsg`/`recvmsg`, `epoll`, `eventfd`, `timerfd` | Credenziali, `SCM_RIGHTS`, edge-triggered |
| Sistema, tempo e controllo | `uname`, `sysinfo`, `getrandom`, `clock_*`, capability, `seccomp`, `ioctl` | Identità, CSPRNG, filtri |

L'ampiezza non equivale a capacità desktop. DragonOS copre namespace, cgroup2, seccomp, eBPF e netns senza DRM né Wayland; Rux dichiara 349 syscall, Asterinas più di 240, Moss 109 su AArch64 e KontsnorOS 150+, mentre il software desktop dipende da un sottoinsieme molto concreto e dalla sua semantica esatta.

## 6. vDSO, tempo, ELF e pseudo-filesystem

Una vDSO espone `clock_gettime`, `gettimeofday`, `time` e `getcpu` in una pagina di dati condivisa tra kernel e userspace, con protocollo di sequenza; se non esiste, le syscall equivalenti devono mantenere il risultato. Il tempo si calibra con TSC, HPET o LAPIC, e i timer POSIX e `nanosleep` devono essere reali, non attese attive.

Il loader ELF64 deve coprire `PT_LOAD`, `PT_INTERP` per `ld.so`, PIE/`ET_DYN` con bias, static-PIE, `auxv` con `AT_RANDOM`, `AT_EXECFN`, `AT_PLATFORM` e `AT_SYSINFO_EHDR`, e uno stack iniziale allineato. Nei pseudo-filesystem, `/proc` pubblica stati reali, `/sys` offre symlink, attributi e `uevent` scrivibile, e `/dev` apporta devtmpfs, console, PTY e `/dev/shm`; non conviene forzare la sola lettura se systemd scrive, e `statx` deve riportare `STATX_ATTR_MOUNT_ROOT` con `st_dev`/`st_rdev` coerenti.

## 7. Verifica della compatibilità ed errori che insegnano

La verifica combina test host per strutture e parser, test in guest per syscall, confronto differenziale dello stesso binario su Linux host e sul kernel target —output, `errno`, campi ed effetti— e sottoinsiemi di LTP (`syscalls/`, `fs/`, `mm/`, `sched/`). Ferrite usa quel confronto in `compare.sh`; Rux riporta 1.139/1.869 casi LTP, 2.706 casi propri e 38 divergenze registrate; Moss impiega `usertest`. `strace` e log reali indicano cosa implementare invece di indovinare.

| Caso | Causa | Lezione |
|---|---|---|
| `poll`/`epoll`/deadlines | Completion nello slot del thread chiamante | Associare l'attesa al leader del gruppo (`resource_slot_for`) |
| `/proc/<pid>/status` | Maschere `SigPnd`, `SigBlk` vuote | Pubblicare stato reale; systemd falliva all'avvio |
| `brk` shrink | Non liberava frame completamente liberi | Corruzione dell'heap nel PID 1 |
| `mremap` assente | Mesa e LLVM dipendono da essa | Il triage di `ENOSYS` ha guidato la sua implementazione |
| AF_UNIX | `SEQPACKET`, sockaddr senza NUL, `SCM_RIGHTS` superficiale, `SIOCOUTQ` con `ENOTTY` | dbus-broker e systemd-coredump esigono il dettaglio |
| Static-PIE e `ld.so` | `ET_DYN` senza `PT_INTERP` senza bias né `auxv` completo | `ldconfig` e glibc dinamico dipendono da ciò |
| Netlink ACK | `nlmsg_pid` e padding errati | iproute2 e NetworkManager falliscono |

## 8. Confronto tra approcci

| Progetto | ABI | Strategia e userland | Lezione di compatibilità |
|---|---|---|---|
| Rux | Linux come specifica (349 syscall) | Ubuntu 22.04 GNOME e 24.04 con systemd | LTP in guest, divergenze registrate |
| Ferrite | Linux x86_64 diretta (glibc/musl) | Stile Arch con PKGBUILD, labwc | Suite differenziale e self-host come stress |
| Zinnia | POSIX + estensioni Linux/BSD | Bootstrap proprio tipo Void/XFCE | Moduli ELF condivisi e costo della toolchain |
| justOS | Traduzione Linux + Wine | Pacchetti Debian su JustFS | Test di client Wayland stock |
| Scarlet | Multi-ABI su oggetti comuni | Bundle Debian/Android, `wayland-bridge` | Isolare la traduzione in userspace |
| Asterinas | 240+ syscall Linux, senza moduli Linux | AsterNixOS, OSDK | Framekernel; Wayland ancora aperto |
| Ferrix | Sottoinsieme Linux + ABI nativa | Userland proprio e binari Debian | Personalità Linux separabile per misurarne il costo |
| Moss | Linux AArch64, 109 syscall | Arch/Alpine AArch64 | `async fn` nelle syscall bloccanti |

## 9. Caso di studio: Kavrion e X

Kavrion reimplementa l'ABI di userspace di Linux x86_64 e non la KABI; non carica moduli `.ko`. L'identità vive in `kernel-abi/src/identity.rs`: `SYSNAME=Linux`, `PRODUCT=Kavrion`, `PRODUCT_VERSION=0.1.0`, `RELEASE=0.1.0-kavrion` e `VERSION=#1 Kavrion 0.1.0`, consumati da `uname(2)`, `/proc/version` e `/proc/sys/kernel/{ostype,osrelease,version}`. Lo strato di distribuzione (`/etc/os-release`, `/etc/issue`, MOTD, login) mostra X + Kavrion; la politica vigente ritira «Linux» dal marchio visibile e lo riserva alla compatibilità. Il taint `old-kernel` di systemd per la versione `0.1.0` si accetta come benigno e non si nasconde con una versione falsa.

Il dispatch si organizza in `repos/kernel/src/syscall/` con sottodirectory `fs/`, `fs_extra/`, `misc_extra/`, `net/`, `time/`, `xattr/` e `namespace/`, più `numbers.rs` e `mount_api.rs`. Le strutture ABI usano `#[repr(C)]` con test di `size_of`/`offset_of`; i puntatori e le lunghezze di userspace si validano e si copiano con `copy_from_user`/`copy_to_user`; ciò che non è implementato restituisce `-ENOSYS`, oppure `EINVAL`/`ENOTTY` quando spetta. Il triage dei log `kernel: enosys NNN` classifica ogni caso tra implementare, stub corretto o benigno; numeri storici sono 25 (`mremap`), 81 (`fchdir`), 164, 221, 248, 251/252 (`ioprio_*`), 275 (`splice`), 303, 321, 326, 334, 437 (`openat2`), 463 e 467 (`open_tree_attr`), il cui stato attuale va confermato in `numbers.rs` e nei log recenti.

| Livello | Stato 2026-12 in Kavrion |
|---|---|
| L0–L3 | Validati in QEMU, incluso systemd 262 come PID 1 |
| L4 | Parziale: Wayland software con Hyprland/Quickshell come caso di test |
| L5–L6 | Fuori dall'MVP |

I test sono host (strutture, parser, permessi, syscall pure) e guest, con fixture che eseguono la stessa operazione su Linux host e su Kavrion e confrontano output ed `errno`, più `strace` quando disponibile. Gli smoke coprono systemd 262 fino a multi-user/login, NetworkManager, dbus-broker, udev, sandbox, TPM/Secure Boot in QEMU/OVMF e KMA. Ogni divergenza si collega a un test e ogni `ENOSYS` si classifica. Limiti dichiarati: senza KABI né `.ko`, `ptrace` parziale, casi come 467 documentati come benigni o non implementati, e in sospeso una suite differenziale ampia con sottoinsiemi LTP e xfstests locali.

## Conclusioni

La compatibilità Linux è un contratto osservabile e cumulativo: numeri, strutture, flag, errori ed effetti devono coincidere anche se l'architettura interna differisce. La separazione tra ABI di userspace, KABI e identità di distribuzione permette di eseguire binari esistenti senza falsificare il marchio né assumere il modello interno di Linux. I livelli L0–L6, la registrazione delle divergenze e la verifica differenziale trasformano la compatibilità in evidenza misurabile; i guasti di semantica in segnali, `poll`, `brk`, `mremap` o AF_UNIX mostrano che l'interfaccia ampia non basta se i dettagli non vengono rispettati. Resta da confrontare in modo omogeneo suite LTP, xfstests e differenziali.

---

*Serie «La frontiera del nucleo»: [indice](../introduccion-y-metodo/) · precedente: [Modelli di organizzazione e frontiera di fiducia — La frontiera del nucleo — II](../modelos-de-kernel-y-frontera-de-confianza/) · successivo: [Memoria, processi e IPC — La frontiera del nucleo — IV](../memoria-procesos-e-ipc/).*
