---
title: "Stato dell'arte: kernel in Rust — La frontiera del nucleo — XI"
description: "Rassegna di 25 kernel in Rust con ABI Linux o desktop proprio: matrice comparativa, lezioni da Ferrix, Ferrite, Rux, Zinnia e Asterinas, checklist Wayland e lacune aperte."
keywords: ["kernel in Rust", "ABI Linux", "Wayland", "DRM/KMS", "framekernel", "microkernel", "verifica formale", "IOMMU", "LTP", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 11
categories: ["Tecnologia", "Ricerca", "Kernel Rust", "Stato dell'arte"]
image: "/images/blog/nucleo-frontera-11.webp"
---

# Stato dell'arte: kernel in Rust — La frontiera del nucleo — XI

## Riassunto

Questa parte esamina quali kernel in Rust implementano un'ABI di userspace Linux e/o eseguono un desktop reale, in particolare Wayland, e quali decisioni meritano di essere studiate o evitate. Con istantanea del 2026-12-18, confronta 25 progetti e Kavrion/X come uno tra gli altri, sintetizza lezioni dai principali e accumula una checklist Wayland su quattro livelli.

## 1. Domanda di ricerca, taglio e criteri

La rassegna incrocia due assi: compatibilità dell'ABI di userspace (sottoinsieme Linux, ABI Linux come specifica, ABI propria o multi-ABI) e capacità desktop (compositor Wayland proprio, client stock su DRM, X11, framebuffer o nessuno).

I dati sono un'istantanea del 2026-12-18 di repository e pagine pubbliche; licenze, stelle e stato cambiano. Non si sono eseguiti kernel di terzi: le loro affermazioni sono quelle delle loro fonti (codice, documentazione, articolo ATC'25 di Asterinas, blog di Zinnia del 2026-10-21). Le stelle di quella data —~5.218 in Asterinas, 0 in KontsnorOS, FreeTNU e Lynux— indicano solo attività.

## 2. Matrice comparativa

| Progetto | Licenza | Stile | ABI | Userland | Desktop / Wayland | Migliore lezione |
|---|---|---|---|---|---|---|
| **Ferrix** | MIT | Monolitico; driver ring 3 IOMMU | Sottoinsieme Linux/glibc | Proprio/Debian; btrfs; A/B | `hyprix` Wayland, `yserver` X11, GPU ring 3 | Compositor userspace; driver riavviabili |
| **Ferrite** | MIT | `no_std` x86_64, UEFI, vDSO | ABI Linux x86_64 (glibc/musl) | Arch/AUR con PKGBUILD | `labwc` + wlroots; DRM/KMS/GEM, syncobj, NVIDIA | Ricetta DRM/KMS/GEM; ABI differenziale; hardware sicuro |
| **Rux** | MIT | Monolitico Rust multi-architettura | ABI Linux specificata: 349 syscall | Ubuntu 22.04/24.04 GNOME Wayland; OpenHarmony | GNOME Wayland x86_64/riscv64 | LTP, `unsafe` 1,16 % con cancello, divergenze |
| **Zinnia (Rust)** | BSD-3-Clause | Monolitico modulare; driver ELF in initrd | POSIX + Linux/BSD | Bootstrap Void/xbps | Weston + XFCE in QEMU e ThinkPad E14 G7 | Wayland/X11 reale; costi della toolchain |
| **Asterinas** | MPL-2.0 | Framekernel OSTD + servizi sicuri | 240+ syscall; senza moduli Linux | AsterNixOS; self-host Nix/QEMU | `aster-drm`: GEM dumb, KMS, Xorg modesetting; Wayland e dma-buf aperti | Framekernel, dispositivo tipizzato, overlayfs, OSDK |
| **Scarlet** | MIT | Kernel Rust + moduli; hypervisor SHV | Multi-ABI: nativa, Linux parziale, Android, xv6 | Debian AArch64; container OCI | SWS proprio + `wayland-bridge` userspace | ABI su oggetti comuni; ponte isolato |
| **justOS** | GPL-3.0 | Monolitico Rust; FS/GUI propri | ABI Linux tradotta + Wine | Debian/JustFS (glibc, GTK3, Firefox) | Desktop CPU proprio; client Wayland stock | `wl-test` + cattura; A/B 24 MiB |
| **StarryOS** | Apache-2.0 | Monolitico su ArceOS | Compatibile Linux via ArceOS | Alpine rootfs | Xorg + fbdev + evdev + dwm | Sottosistemi in crate; rootfs Alpine |
| **SaeOS** | AGPL-3.0-only | Sperimentale Rust x86_64 | Sufficiente per Sway/foot | Immagine propria con libc++, Sway | Sway + foot, virtio-gpu software, multi-VT | Ricetta minima Wayland software; licenza AGPL |
| **DragonOS** | GPL-2.0 | Rust per cloud/sandbox | ABI Linux; rootfs Ubuntu 24.04 | Ubuntu 24.04; Docker/Cube Sandbox | Solo framebuffer/fbcon | Ampiezza cloud (namespaces, cgroup2, seccomp, eBPF, nftables) |
| **KontsnorOS** | GPL-3.0 | Rust POSIX/Linux ABI | 150+ syscall; primitive Wine | Arch/Alpine; container | Framebuffer VRAM/fbdoom | Arch si avvia con ~150 syscall; senza DRM/Wayland |
| **OchraOS** | GPL-2.0-only (kernel; SPDX misto) | Framekernel x86_64 UEFI, SMP, KASLR | Obiettivo Linux 6.12 | Arch pianificato; A/B EROFS | OchraWM proprio pianificato | Vicino a Kavrion; roadmap onesta; licenza da rivedere |
| **FreeTNU** | BSD-2-Clause | Unix-like Rust x86_64 | ABI propria | tsh, coreutils, tpkg, sysinstall | X11 funziona; Plasma Wayland bloccato | Checklist kernel per Plasma Wayland |
| **Moss** | MIT | Kernel Rust asincrono AArch64 | ABI Linux AArch64, 109 syscall | Arch AArch64, Alpine | Nessuno | `async fn`, `.interruptable()`, EEVDF SMP, 230+ test |
| **Kerla / FTL** | Incerta (verificare) | Kerla: Rust ABI Linux; FTL: kernel minimo + livello OS | Compatibilità Linux | Initramfs/Docker; container/unikernel | Nessuno | FTL separa la compatibilità Linux in userspace |
| **Redox** | MIT | Microkernel Rust | ABI propria + relibc | Userland proprio, COSMIC, pkgutils | Orbital (non Wayland) | Costo di driver/userspace nel microkernel |
| **vibeOS** | MIT | Monolitico AArch64 senza dipendenze | ABI propria con handle/diritti | Userland proprio (~259k righe) | Compositor proprio con damage tracking | Kernel 739 KiB; object model pulito; test di pixel/input |
| **Nyx** | Apache-2.0 | OS Rust x86_64 su portatile reale | ABI propria | Userland proprio | Meridian + GPU Intel Gen9 propria | Costo reale di GPU/Wi-Fi su hardware fisico |
| **Lynux** | Senza licenza | Kernel Rust x86_64 | ABI Linux; ext4, SMP | Ubuntu + server | Nessuno | Non copiare; idee di test differenziali |
| **rukernel** | GPL-2.0 | Framekernel Rust pianificato | Specifica Linux 7.3 generata | — | Roadmap | ABI come dati, oracolo differenziale, Verus, budget TCB |
| **FluOS** | Apache-2.0 | Kernel Rust x86_64 | ABI Linux per statici musl (~100 syscall) | zsh/oh-my-zsh/starship | Console framebuffer | Superficie ABI minima |
| **IRON OS** | GPL-3.0 | Kernel Rust x86_64/x86-32/AArch64 | ABI Linux per binari | Runtime/shell/browser propri | `iron-desktop`, non Wayland | Desktop proprio contro ecosistema |
| **Rabbit** | GPL-2.0 | Kernel Rust x86_64 | Esegue binari Linux | Runtime proprio | Senza desktop | Approccio sandbox/applicazione |
| **qunix** | Apache-2.0 | Monolitico Rust M0 | ABI Linux pianificata | Pianificato | Nessuno | Driver Linux isolati in userspace con IOMMU |
| **Trames runtime** | GPL-3.0 | Livello kernel/OS in userspace su altri SO | Syscall Linux in userspace | Runtime condiviso | Servizi Wayland/Vulkan/media userspace | Architettura alternativa, non bare metal |
| **Kavrion/X** | GPL-3.0-or-later/commerciale | Framekernel Rust; `unsafe` in `kernel-core`/arch | ABI Linux x86_64; senza KABI | Arch/X con xpm/policy/xinstall/ISO | Smoke Wayland (DRM/KMS, evdev, llvmpipe), senza desktop completo | TCB circoscritto, pacchettizzazione nativa; DRM meno maturo |

## 3. Lezioni dai progetti di prima linea

### 3.1 Ferrix: personalità Linux e driver isolati

Ferrix è un kernel monolitico Rust con avvio 0–12 verificato su x86_64, AArch64 e ARMv7-A e ABI nativa di handle (`Vmo`, `Channel`, `Port`, `Job`). I driver girano in ring 3: `devmgr` lancia ciascuno come processo con `IoMapping` per BAR, `Interrupt` legata alla `Port`, `Vmo` per DMA con IOMMU obbligatorio e `Channel` verso il kernel; il percorso dati usa anelli condivisi, non IPC per richiesta, e i `Job` permettono di riavviare un driver bloccato. `hyprix` è un compositor Wayland userspace con configurazione in stile Hyprland, `yserver` copre X11 per Steam/Proton, e btrfs RW in ring 3 si verifica con `btrfs check` dopo centinaia di tagli di QEMU. Lezione: compositor in userspace, kernel generico e personalità Linux separabile (`linux_abi=off`).

### 3.2 Ferrite: ricetta desktop Arch/Wayland

Ferrite combina kernel `#![no_std]` x86_64, loader UEFI e vDSO (~60k righe) per x86-64-v3 (x2APIC, TSC-deadline, FSGSBASE, PCID, XSAVES, P/E). Prova kernel, VM e SMP fino a 24 CPU con run queue per CPU, work stealing, tickless, VMA in albero B, COW, buddy/slab, futex, segnali POSIX, epoll/eventfd/timerfd/signalfd/memfd, AF_UNIX, ELF glibc/musl e 2048 PTY. La sua ricetta Wayland è DRM/KMS/GEM, syncobj, fbcon/simpledrm e stack NVIDIA OpenRM/nvdriver opzionale; `ferrite-userland` impacchetta con PKGBUILD `labwc` + wlroots. `compare.sh` esegue lo stesso binario su Linux host e su Ferrite in nove suite; le policy hardware (blocklist PCI, NVMe in sola lettura fino ad autorizzazione di scrittura, allowlist amministrativa) sono un modello per il bring-up.

### 3.3 Rux: ABI come specifica e verifica

Rux tratta l'ABI Linux come specifica: 349 syscall, ext4, proc/sys, binder, io_uring; ~454k righe, 557 file in `kernel/src` (~413k, 97 % Rust), x86_64/riscv64/aarch64. LTP 1.139/1.869 e 2.706 casi di kernel. L'`unsafe` è 4.427 su 382.803 righe (1,16 %) in 21 file verificati, con cancello di macchina e 412 file `#![forbid(unsafe_code)]`; somma 164 Kani, 1.190 test di host, 8 Loom, 4 SPIN, Miri notturno e 38 divergenze registrate. Il suo scheduler a coda globale ha cinque classi (stop, deadline EDF+CBS, RT, fair, idle); pick 89–98 ns, lock 241–273 ns, contesto 1,23 µs. Boot di GNOME in 2.100 s con 4 CPU e zero panici. Lezione: la conformità ABI si gestisce con misurazione, cancelli e registrazione delle divergenze.

### 3.4 Zinnia: evidenza su hardware e critiche a Rust

Zinnia dimostra Weston Wayland e XFCE X11 in QEMU e su un ThinkPad E14 G7 reale, con DRM/KMS, evdev, fbcon, driver ELF condivisi da initrd, ACPI via uACPI e avvio Limine. Il suo passaggio a C23 (2026-10-21) documenta i costi di Rust: Cargo/rustc per moduli condivisi e target propri, dipendenza da nightly e `-Zbuild-std`, `alloc` senza allocazioni fallibili né costruzione in loco, stack di kernel ≥28 KiB (fino a 128 KiB in debug), release citata in 14,60 s su Threadripper 9960X, ~7.390 file e 4,0 GiB di build, e `dyn Trait` con interior mutability in VFS/DRM. Avverte che meno `unsafe` non garantisce sicurezza: sincronizzazione, scheduler, VM e DMA sono delicati. Lezione: la prova su hardware è preziosa; gli avvisi su stack e vtable valgono per ogni kernel Rust.

### 3.5 Asterinas: framekernel e dispositivo tipizzato

Asterinas è il riferimento del framekernel: OSTD confina l'`unsafe` (~14 % del codice nell'articolo ATC'25) e servizi e driver si scrivono in Rust sicuro; 240+ syscall Linux, quattro architetture (x86_64, aarch64, riscv64, loongarch64), più di 250k righe, OSDK e `ktest`. Spiccano `CortenMM`, `aster-device` con modello tipizzato (`Driver<B>`, `ClassDevice<C>`, `Attr<D>`) e sysfs tipizzato, e `aster-drm` con `/dev/dri`, GEM dumb e KMS, che abilita Xorg con modesetting e llvmpipe. Wayland nativo resta aperto (issue #4070, 2026-10-24) e dma-buf/PRIME è in corso (PR #4518, 2026-12-17). Aggiunge overlayfs, propagazione dei mount, nuova API di mount, virtio-fs e self-host. Lezione: il framekernel esige API solide; il dispositivo tipizzato riduce gli errori; dma-buf/PRIME è la base di `linux-dmabuf` hardware.

### 3.6 Scarlet, justOS e SaeOS

Scarlet supporta ABI multiple (nativa, Linux parziale, Android, xv6) su oggetti comuni, con hypervisor SHV; `wayland-bridge` traduce Wayland in userspace verso il proprio compositor SWS, isolando la traduzione in un processo non privilegiato. justOS traduce l'ABI Linux (statico e glibc dinamica via `ld.so`), aggiunge Wine e pacchetti Debian su JustFS; il suo desktop proprio si disegna su CPU e un client Wayland stock si prova con DRM Linux. `test-wayland.sh` (`wl-test` + cattura di pixel) è un modello indipendente dal compositor; l'A/B da 24 MiB con SHA-256/`BOOT.CTL` e il boot pack di driver in volume di sola lettura sono riutilizzabili. SaeOS dà la ricetta minima: Sway + foot su virtio-gpu software, multi-VT e build Nix; la sua AGPL-3.0-only limita il riutilizzo a idee e progetto.

### 3.7 Altri progetti e contributi specifici

StarryOS usa crate (`starry-process`, `starry-signal`, `starry-vm`) e esegue Xorg con fbdev/evdev su Alpine. DragonOS copre il cloud (namespaces, cgroup2, seccomp, eBPF) senza DRM/Wayland; KontsnorOS avvia Arch/Alpine con 150+ syscall; FluOS serve statici musl con ~100 syscall. FreeTNU documenta perché blocca Plasma Wayland: DRM/KMS, render node, memfd, timerfd/signalfd, inotify, uevent, seat. Moss usa `async fn` bloccante, `.await`, impedisce di trattenere spinlock alla sospensione e offre `.interruptable()`. vibeOS raggiunge kernel da 739 KiB e immagine da 10,8 MiB, con handle/diritti e compositor con damage tracking. Nyx documenta il costo di GPU Intel Gen9 e Wi-Fi propri; FTL sposta la compatibilità Linux in userspace. OchraOS, rukernel e qunix esplorano framekernel, ABI come dati con Verus e driver userspace con IOMMU; Lynux è privo di licenza e Trames opera in userspace.

## 4. Checklist accumulata per Wayland (livelli 0–3)

### 4.1 Livello 0: ABI e impiantistica

ELF64, `ld.so`, PIE/static-PIE e `auxv`; `memfd_create` con sealing, `/dev/shm`, `mmap` condiviso scrivibile, `msync` e `mremap`; `epoll`/`poll` con `eventfd`, `timerfd` e `signalfd`; `futex`, thread, segnali e TLS; AF_UNIX con `SCM_RIGHTS`, credenziali, socket astratte; `inotify` reale, `openat2`/`statx`, `/proc`, `/sys`, `prctl`, capability e `seccomp`.

### 4.2 Livello 1: DRM/KMS e buffer

`/dev/dri/card0`, `VERSION`/`GET_CAP`/`SET_CLIENT_CAP`/master; `GETRESOURCES`, CRTC/encoder/connector, proprietà e blob; `ADDFB2`/`RMFB`, dumb buffer, mmap e GEM handle; `SETCRTC`, `PAGE_FLIP`, eventi, commit atomico; master/VT (`VT_SETMODE`, `KDSKBMODE`, `VT_ACTIVATE`, `VT_EVENT`). Render node, GBM/EGL, dma-buf/PRIME e syncobj solo per accelerazione/`linux-dmabuf`; llvmpipe + `wl_shm` basta per iniziare.

### 4.3 Livello 2: input, seat e servizi

evdev e ioctl di libinput; sysfs/uevent/udev, `/sys/class/input`, `/sys/class/drm`, `/sys/class/tty`; logind/seatd, permessi/ACL, `XDG_RUNTIME_DIR`; systemd --user, D-Bus, journald, portali, PipeWire e XWayland opzionale.

### 4.4 Livello 3: sessione e strategia di test

1. Test di host per struct, ioctl e ABI.
2. Smoke Wayland generico (logind/seat/weston-headless/`wl_shm`).
3. Client Wayland stock con `wl_shm`, `xdg-shell` e cattura di pixel, senza accoppiamento al compositor.
4. Matrice opzionale di compositor (Sway, Weston, labwc, KDE, GNOME) installati tramite pacchetti.
5. Matrice di hardware/modeset e soak prolungato.

## 5. Lacune aperte e opportunità

- **Wayland nativo in un framekernel con TCB piccolo.** Asterinas non ce l'ha ancora; Kavrion/X ha solo uno smoke Wayland generico e DRM meno maturo di Asterinas.
- **Sessioni installabili con pacchetti Arch, repository firmato e installer su kernel pulito.** Ferrite si avvicina con PKGBUILD; Kavrion/X apporta xpm, policy, xinstall e ISO in linea.
- **Validazione riproducibile di sessione generica con client stock**, senza accoppiamento al compositor.
- **Contabilità automatica di `ENOSYS`** e triage dei log di systemd, udev e NetworkManager.
- **Conformità ABI e di filesystem con LTP/xfstests** in un quadro riproducibile.
- **Hardware fisico comune.** Quasi tutti sono in QEMU o su una o due macchine; Nyx, Ferrix e Zinnia sono eccezioni. dma-buf/PRIME e GPU accelerata restano il requisito duro.

## 6. Lezioni trasversali e licenze

1. **L'ABI ampia non dà desktop.** DragonOS, KontsnorOS, FreeTNU e FluOS eseguono software Linux senza DRM né Wayland; chi esegue desktop padroneggia DRM/KMS, input, shm, AF_UNIX e seat.
2. **Il TCB piccolo si accredita con meccanismi verificabili.** Liste di consentiti, cancelli di macchina, misurazione di `unsafe` e verifica formale separano Rux, Asterinas e Ferrix.
3. **Il confronto differenziale con Linux è l'oracolo più utile.** Eseguire lo stesso binario o operazione su host e guest rileva errori di semantica invisibili ai test unitari.
4. **Ogni affermazione ha bisogno di una prova che possa fallire** e di un controllo negativo che confermi che fallisce rompendo la verifica.
5. **Le licenze condizionano il riutilizzo.** MIT, BSD e Apache-2.0 permettono di riutilizzare con attribuzione e avvisi (Apache include concessione di brevetti); MPL-2.0 è copyleft per file; GPL-2.0-only è incompatibile con GPL-3.0-only; AGPL-3.0-only è copyleft forte anche in rete; senza licenza non si riutilizza. Non è consulenza legale.
6. **I progetti credibili pubblicano i limiti.** I maturi dichiarano «non finito»; i README con titoli senza test, release né log non sono evidenza.

## 7. Fonti e verifica

Fonti pubbliche consultate il 2026-12-18 (riverificare licenze e stato):

- **Ferrix:** https://github.com/ferrix-os/ferrix · https://ferrix-os.org
- **Ferrite:** https://github.com/lxe/ferrite · https://github.com/lxe/ferrite-userland
- **Rux:** https://github.com/topkernel/Rux · https://topkernel.github.io/Rux/en/
- **Zinnia:** https://github.com/zinnia-os/zinnia · https://zinnia-os.org · https://github.com/zinnia-os/bootstrap
- **Asterinas:** https://github.com/asterinas/asterinas · https://asterinas.github.io/book/
- **Scarlet:** https://github.com/petitstrawberry/Scarlet · http://scarlet-os.org
- **justOS:** https://github.com/justapps-it/justOS · https://justos.dev
- **StarryOS:** https://github.com/Starry-OS/StarryOS · https://github.com/arceos-org/starry-next
- **SaeOS:** https://github.com/sae-os/saeos · https://saeos.dev
- **DragonOS:** https://github.com/DragonOS-Community/DragonOS · https://dragonos.org
- **KontsnorOS:** https://github.com/Kontsnor/KontsnorOS · https://www.kontsnor.com
- **OchraOS:** https://github.com/Kocurowy96/OchraOS
- **FreeTNU:** https://github.com/tnuproject/freetnu
- **Moss:** https://github.com/hexagonal-sun/moss-kernel
- **Kerla / FTL:** https://github.com/nuta/kerla · https://github.com/nuta/ftl
- **Redox:** https://github.com/redox-os/redox · https://www.redox-os.org
- **vibeOS:** https://github.com/DimitriFourny/vibeOS
- **Nyx:** https://github.com/Asmodeus14/Nyx
- **Lynux:** https://github.com/Lyncredible/lynux
- **rukernel:** https://github.com/tamnd/rukernel
- **FluOS:** https://github.com/RodolfoBonis/FluOS
- **IRON OS:** https://github.com/macorredor270/iron-os
- **Rabbit:** https://github.com/NicolasBecasAzagra/Rabbit
- **qunix:** https://github.com/quinnjr/qunix
- **Trames runtime:** https://github.com/project-trames/trames-runtime

Documentazione citata: `docs/desktop-kde-wayland.md` (FreeTNU), `docs/graphics/wayland-bridge.md` (Scarlet), `scripts/test-wayland.sh` e `scripts/linux/wl-test.c` (justOS), `docs/sway.md` (SaeOS), `docs/x11.md` (StarryOS); ATC'25, issue #2938, #3126, #4070 e PR #4518 (Asterinas); blog «Rewriting» di Zinnia (2026-10-21). Kavrion/X usa documentazione interna senza URL pubblica. CottonOS (https://github.com/aryansrao/CottonOS) è escluso per bassa sovrapposizione e licenza incerta.

## Conclusioni

L'evidenza mostra tre risultati. Primo, diversi kernel Rust implementano un'ABI Linux utilizzabile con TCB diversi: monolite con verifica differenziale (Ferrite), specifica con LTP (Rux), personalità Linux su oggetti (Ferrix) e framekernel (Asterinas). Secondo, Wayland o X11 con client reali è fattibile con DRM/KMS, input, shm, AF_UNIX e seat, con dimostrazioni su hardware (Zinnia), NVIDIA (Ferrite), compositor proprio (Ferrix) e ricette minime (SaeOS). Terzo, nessun progetto riunisce TCB piccolo, Wayland accelerato, pacchetti standard e validazione riproducibile ampia.

Mancano dma-buf/PRIME e GPU reale, validazione di sessioni con client stock, conformità ABI/filesystem in quadri locali, triage di `ENOSYS` e hardware fisico. Lavori futuri devono misurarli con test che possano fallire, confronto con Linux, limiti pubblicati e licenze compatibili.

---

*Serie «La frontiera del nucleo»: [indice](../introduccion-y-metodo/) · precedente: [Dimensioni, prestazioni e validazione — La frontiera del nucleo — X](../tamanos-rendimiento-y-validacion/) · successivo: [Pattern, rischi e agenda aperta — La frontiera del nucleo — XII](../patrones-riesgos-y-agenda/).*
