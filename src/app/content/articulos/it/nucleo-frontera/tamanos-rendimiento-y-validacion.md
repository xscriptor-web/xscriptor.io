---
title: "Dimensioni, prestazioni e validazione — La frontiera del nucleo — X"
description: "Studio di misurazioni di dimensioni, avvio e prestazioni, budget di memoria, piramide dei test, ABI differenziale, fuzzing, verifica formale e riproducibilità."
keywords: ["prestazioni", "benchmark", "avvio", "QEMU", "OVMF", "KVM", "ABI differenziale", "fuzzing", "verifica formale", "riproducibilità", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 10
categories: ["Tecnologia", "Ricerca", "Sistemi operativi", "Prestazioni e test"]
image: "/images/blog/nucleo-frontera-10.webp"
---

# Dimensioni, prestazioni e validazione — La frontiera del nucleo — X

## Riassunto

Questa parte esamina come si misura e si valida un kernel: condizioni, dimensioni, binari, immagini, memoria, prestazioni di avvio, piramide dei test, ABI differenziale, fuzzing, verifica formale e riproducibilità. Usa Kavrion/X (2026-12-17/20) come esempio circoscritto e confronta Rux, Ferrite, Ferrix e Asterinas.

## 1. Metodo di misurazione e livelli di evidenza

Le cifre sono di istantanea: codice e binari del 2026-12-20; prestazioni e test di misurazioni documentate (2026-12-17/19), con profilo, macchina, carico e versione. L'evidenza va da E1 (misurazione locale con log) ed E2 (test verde) a E3 (documentato), E4 (capacità autodichiarata) ed E5 (voce); un E1 non si generalizza.

Fissare lo scenario è obbligatorio: profilo release o debug (~3× più lento ed esaurisce i timeout), KVM o TCG, CPU/RAM, versione e timeout. Ogni validazione registra comando, profilo, accelerazione, CPU/RAM, log, marcatori, guasti, avvisi, data e versione; senza questo, un «verde» non è evidenza.

Il metodo separa le fasi (firmware, stub, kernel, initramfs, systemd e primo uso), ripete per dare intervallo e mediana, confronta il tempo reale (wall clock) con `Startup finished in ...`, registra i log e confronta con lo stesso rootfs e lo stesso hardware.

Per confrontare le fonti ci sono livelli A (codice, documentazione e misurazioni proprie), B (repository e documentazione pubblica di altri kernel) e C (sintesi e note). Le cifre esterne si confrontano con test, release e log; pubblicare comando e ambiente, e applicare lo stesso criterio su entrambi i lati, sono requisiti di confrontabilità.

## 2. Dimensioni del codice e limiti

Le righe non misurano la qualità; dimensionano lo sforzo e il peso relativo. Poiché i criteri variano (test inline, generati, userland, commenti), confrontare richiede lo stesso criterio oppure `cloc`/`tokei`. La misurazione (2026-12-20) conta i file `.rs` con test inline, spazi bianchi e commenti ed esclude `target/`, `vendor/`, `.local/`, strumenti e script.

| Componente | File `.rs` | Righe `.rs` |
|---|---:|---:|
| `repos/kernel` | 282 | 121.698 |
| `repos/kernel-fs` | 100 | 39.046 |
| `repos/kernel-drivers` | 91 | 40.574 |
| `repos/kernel-core` | 58 | 18.810 |
| `repos/kernel-net` | 56 | 18.240 |
| `repos/kernel-gfx` | 28 | 8.647 |
| `repos/kernel-libs` | 31 | 10.174 |
| `repos/kernel-abi` | 15 | 2.698 |
| `repos/kernel-tests` | 23 | 10.045 |
| `repos/kernel-user` | 6 | 1.356 |
| `repos/kernel-tools` | 2 | 1.133 |
| `repos/kernel-boot` | 2 | 257 |
| `libs/ext4-ro` | 37 | 11.203 |
| `libs/free-list-alloc` | 2 | 910 |
| **Totale** | **733** | **284.791** |

Il grosso sta nei servizi (`kernel`, `kernel-fs`, `kernel-drivers`, `kernel-net`); il TCB (`kernel-core`/architettura e `kernel-abi`/`boot`) è una frazione piccola, coerente con il framekernel. Limiti: 600 righe morbido e 800 duro; `unsafe` proibito fuori dal TCB (debito documentato per loader, copie e init), obiettivo < 5 %; 14 membri, 13 repository; Rust 1.100.0; target `x86_64-unknown-none`/`x86_64-unknown-uefi`; dipendenza `uefi = "=0.42.0"`.

Fuori dal caso, Rux aggiunge 454k righe (453.501 in `kernel/`, 97 % Rust), `unsafe` di 4.427 righe (1,16 %, 21 file verificati), 349 syscall e ~2.706 casi; Asterinas supera 250k (~200k Rust) con TCB ~14 % in OSTD, 240+ syscall e 4 architetture; Ferrite è intorno a 60k righe Rust tra kernel, loader UEFI e vDSO; Zinnia cita 14,60 s di build e ~7.390 file/4,0 GiB. Kavrion resta nell'intervallo piccolo o medio; le righe non misurano la qualità.

Le righe non riflettono nemmeno generazione, copertura o difficoltà: Rux e Asterinas accompagnano la cifra con un budget di `unsafe`, syscall e test. Servono per lo sforzo, non per la correttezza.

## 3. Binari, immagini e budget di memoria

I binari dipendono da release/debug, feature e configurazione; le immagini, dal profilo e da ciò che è incorporato. Le cifre (2026-12-20) sono `stat` della release.

| Artefatto | Dimensione |
|---|---:|
| `kernel-uefi.efi` release | 3.653.120 B (~3,48 MiB) |
| `initramfs.cpio` ufficiale | 13.312 B (~13 KiB) |
| `vmlinuz-linux` + `initramfs-linux.img` live | 17.478.144 B (~16,7 MiB) + 247.748.458 B (~236 MiB) |
| ISO online | ~1,2 GiB |

Le cifre live sono di Linux/archiso e l'initramfs ufficiale non include il rootfs. Le cifre precedenti (`BOOTX64.EFI` ~4,6 MiB, initramfs ~20,1 MiB) sono configurazioni diverse, non contraddizioni se si citano data e profilo.

| Risorsa o limite | Valore |
|---|---|
| Regione alta di userspace | 1 GiB |
| Page cache globale | 4096 pagine = 16 MiB, bypass ≥128 KiB |
| `dir_cache` / read-ahead ext4 | 16.384 voci LRU / 8 blocchi |
| Heap UEFI | 512 MiB |
| Processi / fd / percorso | 2048 / 4096 / 4 KiB |
| RAM della VM / obiettivo idle | 4–16 GiB / < 128 MiB |

Il budget di immagine e memoria si fissa per strati: kernel, initramfs, rootfs e stato in esecuzione. Le immagini live si confrontano con cautela perché l'initramfs di archiso include firmware e moduli e il rootfs compresso domina il totale; progetti come vibeOS (10,8 MiB) o justOS (A/B da 24 MiB) ottimizzano il dispiegamento completo. I valori di memoria sono tetti di progetto e vanno confrontati con l'RSS reale; gli stack da 16 KiB con guard page di Rux sono un riferimento esterno.

## 4. Prestazioni di avvio, operazioni e regressioni

| Data e scenario | Avvio | Dettaglio |
|---|---|---|
| 2026-12-17, immagine installata KVM | ~28 s di tempo reale fino al login | `Startup finished in 250 ms (kernel) + 24,897 s (userspace) = 25,148 s`; local-fs 11,793 s; sysinit 22,375 s |
| 2026-12-19, profilo full installato KVM | `Startup finished` 3,65–4,37 s (mediana 3,82 s); login 5,62–6,71 s (mediana 5,81 s) | kernel 124–156 ms + userspace 3,52–4,22 s |
| Linux sullo stesso rootfs | totale 6,3–8,2 s; login 9,5–13,7 s | userspace ~2,8 s; kernel+initrd 3,4–5,3 s |

Il collo di bottiglia dei 28 s stava in userspace e FS, non nel kernel; i guadagni sono venuti da cache, systemd e servizi. Kavrion vince in kernel+init e totale/tempo reale; Linux in userspace puro. Le cifre di 28 s e 3,8 s sono configurazioni diverse.

Ottimizzazioni: `dir_cache` ext4 (LRU 16.384) e inode cache con riferimenti deboli hanno abbassato `stat /usr/bin/ls` da 1,004 ms a 0,068 ms e `scandir+stat /usr/bin` da 1.365,6 ms a 186,7 ms; si sono aggiunti page cache con bypass, read-ahead, ext4 in-place con getdents/readdir in cache e `timeout 0`.

Obiettivi: syscall banale ~0,66 µs (< 1 µs in QEMU); avvio a rootfs < 5 s (~3,8 s in KVM); `cyclictest` p99 < 1 ms. Una regressione > 10 % per release obbliga a indagare; mancano guardie automatiche per tutte le metriche.

Le prestazioni si giudicano per budget per sottosistema (alloc/reclaim, scheduler, FS, IRQ, IPC) e guardie in CI, non per un singolo avvio. Rux pubblica latenze dello scheduler (pick 89–98 ns, lock 241–273 ns, cambio di contesto 1,23 µs) e cancelli; Ferrite prova fino a 24 CPU con run queue e tickless. Un soak di ore con 4 CPU e zero panici misura la stabilità, non la velocità; entrambi gli assi contano, e ottimizzare senza profilo di solito migliora la parte sbagliata.

## 5. Piramide dei test, suite, build e smoke

Un requisito senza test non è implementato; la qualità si misura con traguardi eseguibili, regressioni coperte ed evidenza riproducibile.

| Livello | Cosa prova | Dove | Evidenza |
|---|---|---|---|
| 1 | Logica pura: FS, parser, allocatori, ABI, rete | Host | `cargo test`, property test |
| 2 | Syscall e ABI rispetto a Linux | Host e guest | fixture, differenziale, LTP/strace |
| 3 | Avvio, initramfs, shell, systemd, login | QEMU/OVMF | smoke e log seriali |
| 4 | Pacchetti, rete, Mesa/Wayland, KBI | QEMU/OVMF | xpm, NetworkManager, smoke |
| 5 | Installazione e sistema installato | QEMU/OVMF | xinstall, cidata, E2E |
| 6 | Stress, caos, formale, hardware, prestazioni | Host, QEMU, lab | SMP, power-cut, soak, Loom/Kani/Miri |

La piramide risponde al costo: i test di host intercettano parser, allocatori e layout; gli smoke QEMU/OVMF coprono avvio e integrazione; hardware e soak si riservano a ciò che non è simulabile. Ferrix separa la logica pura in `src/lib` per fuzz, Miri e Loom; Ferrite integra lockdep SMP e differenziali. Senza controllo negativo né log, un test non accredita ciò che copre.

Verifiche host: `cargo fmt --check`, `cargo test --workspace --offline -- --test-threads=1`, `cargo clippy --workspace --all-targets --offline -- -D warnings`, clippy UEFI (`--features uefi --bin kernel-uefi` target `x86_64-unknown-uefi`) e `cargo check --target x86_64-unknown-none`; senza `--all-features`.

| Suite (2026-12-19) | Risultato |
|---|---|
| Workspace | 2797 eseguiti, 0 fallimenti, 1 ignorato |
| `kernel-packaging/tests/run.sh` | verde (≥204 check prima) |
| `mkxiso` / `xpm` / `xpkg` / `xpm-aur` | 729 rootless / 585 / 335 / 83 |
| `sb-sign-test` | omissibile senza strumenti; non contare come verde |

Corti precedenti (2026-12-17): kernel 940, kernel-fs 340, kernel-abi 45, ext4-ro 31; il totale è salito a 2592 e poi a 2797.

Build: kernel `x86_64-unknown-none --release`, stub UEFI `--features uefi`, immagine/ESP `xtask image`, esecuzione/cattura `xtask run`/`screenshot`, sorgenti `xtask dist`. La release è obbligatoria per F6 (debug ~3× più lento); cambi nelle fixture richiedono di ricostruire l'initramfs.

Smoke QEMU/OVMF: `boot-smoke`, `matrix-smoke`, KMA, filemap, PTY, Mesa, Wayland, sandbox, high, TPM e Secure Boot. La matrice incrocia KVM/TCG; CPU 1/4/8; RAM 512 MiB/4/16 GiB; OVMF UEFI, TPM o Secure Boot; disco virtio-blk/NVMe/AHCI; input virtio-input/xHCI/PS/2; rete virtio-net/e1000e/r8169; GPU virtio-gpu 2D/headless/GOP; build release/debug; avvio kernel+initramfs, KBI+systemd-boot o ISO UEFI/BIOS.

## 6. ABI differenziale, caos, verifica formale e riproducibilità

L'ABI differenziale esegue lo stesso binario o operazione su Linux host e guest e confronta uscita, `errno`, struct ed effetti; è il pattern di Ferrite (`compare.sh`), Lynux e OchraOS. Ogni divergenza si registra (Rux: 38 voci); le suite tipo LTP (`syscalls/`, `fs/`, `mm/`, `sched/`) servono da *forcing function* (Rux: 1.139/1.869 LTP e 2.706 casi). Completano `strace`, fixture e test `#[repr(C)]`.

Bug che insegnano: le completion di poll/epoll nello slot del thread invece che del leader causavano fallimenti di GLib/NetworkManager e falsi `POLLNVAL`; `/proc/status` senza maschere di segnali rompeva systemd; lo shrink di `brk` corrompeva l'heap di PID 1; `execve` di Static-PIE esigeva ET_DYN senza `PT_INTERP` e auxv; `mremap` era necessario per Mesa/LLVM.

Stress, caos e formale: `cargo-fuzz` copre parser ELF, cpio, ext4, rete, ACPI e ioctl, con corpus e regressioni; syzkaller attende una superficie L2/L3 stabile. L'iniezione di guasti tocca allocazione, IRQ, DMA e FS, con QEMU morto durante le scritture e verifica di `e2fsck`/mount; lo stress SMP copre lock, migrazione, IPI e TLB shootdown. Ferrix verifica btrfs con `btrfs check` dopo centinaia di tagli di QEMU. Loom e SPIN modellano mutex PI, timer, lock e scheduler (Rux: 8 Loom e 4 SPIN); Kani, CBMC e Miri attaccano `unsafe`, refcount, page table e parser (Rux: 164 Kani; Ferrite: Loom/Kani/CBMC); il soak esige ore con 4 CPU e zero panici (Rux: 2.100 s per GNOME).

La priorità formale segue il costo del guasto: futex, mutex PI, page table, timer e allocatori prima del kernel completo. Kani e CBMC provano `unsafe` e refcount; Loom e SPIN esplorano interleaving piccoli; Miri rileva `undefined behavior`; il fuzzing copre input non affidabile. I modelli devono restare vicini al codice.

Riproducibilità: build offline con `vendor/` e `rust-toolchain.toml`; `SOURCE_DATE_EPOCH`; timestamp riproducibili in mksquashfs, serial/volume ID invarianti in FAT, tar/cpio deterministico, PE/GRUB SBAT deterministico e doppia build confrontata; SBOM (`pkglist`, `sbom.spdx.json`), SHA-256/512, firme GPG/CMS/PE, Secure Boot e TPM. Chiavi di release fuori dal repository; quelle di laboratorio non sono di produzione.

## 7. DoD, report e cultura di evidenza comparata

Una definizione operativa di finito esige formato pulito; test del workspace o del crate interessato in verde; clippy senza avvisi e clippy/check UEFI e `x86_64-unknown-none`; smoke interessati e F6 release; documentazione aggiornata; checklist di sicurezza senza violazioni di dimensione, `unsafe` o dipendenze; ed evidenza collegata (log, comandi, risultati). Riportare include file modificati, API, test, risultato di `check`/`test`, lint, smoke con comando, profilo, accelerazione, timeout e log, limitazioni, lavoro differito e documentazione.

La cultura comparata distingue i maturi: Rux pubblica budget di `unsafe` con cancello, 1.190 test di host (118 suite di proprietà), 164 Kani, 8 Loom, 4 SPIN, Miri notturno, LTP, 38 divergenze e soak di GNOME; Ferrite ha 9 suite (ABI, rete, ext4/JBD2, USB, lockdep SMP, parser, Loom/Kani), `compare.sh`, `selfhost.sh`, fuzzer, soak e netconsole; Ferrix verifica le fasi con controlli negativi, fuzz/Miri e `btrfs check` dopo centinaia di tagli; Asterinas usa OSDK, `ktest` e xfstests; Moss, 230+ test e `usertest`. Il controllo negativo è metodo: rompere la verifica e vedere che il test fallisce.

Pubblicare i limiti è parte dell'evidenza: i progetti credibili dichiarano ciò che non è finito. Senza limiti o log, le cifre spettacolari perdono fiducia; la riproducibilità pesa più della magnitudine. In Kavrion le sue cifre valgono per le istantanee indicate.

## 8. Caso di studio: Kavrion e X

Stato di validazione al 2026-12-20:

| Area | Ultima evidenza |
|---|---|
| Host workspace | 2797 test, 1 ignorato; fmt/clippy puliti (2026-12-19) |
| Strumenti | xpm 585, xpkg 335, xpm-aur 83; mkxiso 729; packaging verde |
| Avvio ISO | UEFI GRUB verificato; il kernel live mostra versione Linux |
| Autoinstallazione online | 41 pacchetti core e 42 con `cowsay`, `KAVRION_INSTALL_DONE`, identità X |
| Full + Hyprland | 111 pacchetti, 117 check; non ripetuto sull'ISO 2026-12-20 |
| Installer / hardware | interattivo in sospeso in VM; hardware e GPU fuori dall'MVP |

E2E: l'offline storico ha installato core con ~210 pacchetti (36 obbligatori) in ~46–58 s e si è avviato in ~28 s; l'ISO online del 2026-12-20 ha chiuso core con 41 e core+`cowsay` con 42 fino a `KAVRION_INSTALL_DONE` con identità X; `full`+Hyprland precedente (111 pacchetti, 117 check, AUR) non è stato ripetuto. Il sistema installato si prova avviando il disco con UEFI/OVMF (systemd-boot → KBI → Kavrion → initramfs → ext4 → systemd → login) e verificando identità, `systemctl --failed`, `journalctl -b`, rete e shell, inclusa la regressione di maschere di segnali in `/proc/<pid>/status` (`SigPnd/ShdPnd/SigBlk/SigIgn/SigCgt`).

Limiti aperti: installer interattivo, marchio visibile senza «Linux», hardware fisico, GPU accelerata, riproducibilità bit a bit, firma di release, TPM fisico e ripetizione di `full` sull'ISO vigente.

## Conclusioni

Misurare e validare sono parte del progetto del kernel: esigono scenario fissato, fasi separate, ripetizione, log e confronto equo. Il binario è moderato, il collo dell'avvio era in FS e userspace, e le cache hanno dominato il miglioramento; gli obiettivi di prestazioni devono diventare guardie automatiche. La validazione matura combina test di host, ABI differenziale, smoke QEMU/OVMF, E2E, caos, fuzzing, modelli formali, riproducibilità e hardware reale. Kavrion copre host, smoke ed E2E online; gli mancano suite differenziale ampia, LTP/xfstests, soak lungo, hardware fisico, firma e riproducibilità completa.

---

*Serie «La frontiera del nucleo»: [indice](../introduccion-y-metodo/) · precedente: [Avvio, pacchettizzazione e ciclo di vita — La frontiera del nucleo — IX](../arranque-empaquetado-e-instalacion/) · successivo: [Stato dell'arte: kernel in Rust — La frontiera del nucleo — XI](../estado-del-arte-kernels-rust/).*
