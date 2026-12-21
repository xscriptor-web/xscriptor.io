---
title: "Sicurezza e isolamento — La frontiera del nucleo — V"
description: "Revisione del modello di minacce e delle frontiere di fiducia nei kernel: TCB e budget di unsafe, protezioni di memoria, controllo degli accessi, IOMMU, verifica e caso Kavrion."
keywords: ["sicurezza dei kernel", "modello di minacce", "nucleo di fiducia", "framekernel", "unsafe in Rust", "W^X", "SMEP SMAP UMIP", "seccomp BPF", "capabilities", "IOMMU", "Secure Boot TPM2", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 5
categories: ["Tecnologia", "Ricerca", "Sistemi operativi", "Sicurezza"]
image: "/images/blog/nucleo-frontera-5.webp"
---

# Sicurezza e isolamento — La frontiera del nucleo — V

## Riassunto

Questa parte esamina la sicurezza di un kernel come problema di frontiere: userspace → kernel, kernel → hardware, rete → kernel, firmware, catena di compilazione e moduli. Si esaminano il nucleo di fiducia e il budget di `unsafe` (monolitico, microkernel, *framekernel*), le protezioni di memoria, il controllo degli accessi con capacità, seccomp BPF e namespace, l'isolamento con IOMMU, Secure Boot e TPM2, e la verifica con Kani, Loom, SPIN, Miri, CBMC e fuzzing. Si confrontano Ferrix, Asterinas, Ferrite, Rux, Scarlet e altri progetti (istantanea 2026-12-18), con un caso di studio circoscritto su Kavrion (taglio 2026-12-20).

## 1. Modello di minacce e frontiere di fiducia

La sicurezza si valuta per le frontiere riconosciute e i controlli applicati a ciascuna. La principale è userspace → kernel: puntatori, lunghezze, descrittori, strutture ABI e dati di rete o dispositivi arrivano da contesti non affidabili. Si aggiungono cinque frontiere che di solito restano fuori dall'analisi: kernel → hardware per DMA, rete → kernel nei parser, firmware → kernel, build → artefatto e moduli → kernel.

| Frontiera | Fiducia | Controllo minimo |
|---|---|---|
| userspace → kernel | non affidabile | validare puntatori/lunghezze, copie sicure, `EFAULT`, fault recovery |
| kernel → hardware (DMA) | non affidabile | IOMMU, validare descrittori, allowlist di registri |
| rete → kernel | non affidabile | parser circoscritti, lunghezze e offset validati, fuzzing |
| firmware → kernel | semi-affidabile | validare ACPI, tabelle, intervalli e checksum |
| build → artefatto | affidabile se firmato | toolchain fissata, vendor, SBOM, firme, riproducibilità |
| moduli → kernel | fiducia limitata | ABI propria versionata, firme, minimo privilegio, simboli ridotti |

La frontiera userspace → kernel la formano centinaia di syscall, ioctl, `/proc`, `/sys`, netlink e socket, ciascuno un parser di dati non affidabili. Senza IOMMU un dispositivo difettoso scrive memoria arbitraria; il firmware è semi-affidabile (mappa di memoria, ACPI, RSDP) e si valida; la catena di compilazione si fida solo con toolchain fissata e artefatti firmati; i moduli esigono ABI versionata, firma e simboli ridotti.

## 2. Nucleo di fiducia e budget di `unsafe`

Il nucleo di fiducia (TCB) è il codice il cui guasto compromette tutto il sistema: tabelle delle pagine e TLB, cambio di contesto, interruzioni, sincronizzazione di basso livello, MMIO e DMA, copia validata da e verso l'utente, caricamento e firma dei moduli, e avvio precoce fino a `init`. Tutto il resto —VFS, rete, driver di protocollo, pianificazione, syscall e sicurezza di alto livello— può restare fuori.

Il monolitico (Linux, BSD, Ferrite, Rux) condivide spazio e privilegi, ottiene chiamate dirette e paga con un TCB grande. Il microkernel (seL4, Redox, QNX) lascia solo IPC, pianificazione e memoria nel kernel, con driver e filesystem in processi isolati e più cambi di contesto. Il *framekernel* (Asterinas, Kavrion) mantiene un unico spazio di indirizzi, concentra l'`unsafe` in un framework con API sicure e scrive i servizi in Rust sicuro; esige un framework solido (senza *undefined behavior* da codice sicuro), espressivo, minimalista ed efficiente, e fallisce quando un servizio necessita di un puntatore grezzo o di `unsafe`.

| Progetto | TCB e budget di `unsafe` | Controllo |
|---|---|---|
| Ferrix | anelli e ruoli; allowlist MMIO | strati di crate, `Driver`/`Resources`, `register_map!` |
| Ferrite | senza divisione formale | lockdep; suite ABI, parser, Loom/Kani |
| Rux | 21 file; 1,16 % di righe `unsafe` | `forbid(unsafe_code)` in 412 file e cancello di macchina |
| Zinnia | `unsafe` minimo con moduli condivisi | avviso su concorrenza, VM, DMA e vtable |
| Asterinas | OSTD, ~14 % del codice (ATC'25) | API sicure, `uaccess`, OSDK, xfstests |
| Kavrion | `unsafe` solo in `kernel-core` e `arch/x86_64` | DAG, `// SAFETY:`, limiti 600/800 |

L'audit combina regole culturali (`forbid(unsafe_code)`, liste di file, `// SAFETY:`) e cancelli meccanici che falliscono se compare `unsafe` fuori dalla lista. Ferrix proibisce `#[path]` e `#[cfg(target_arch)]` fuori da `arch/` e limita il MMIO con un budget per file. Zinnia avverte che meno `unsafe` non equivale a più sicurezza (sincronizzazione, memoria e DMA restano delicati) e ha documentato attriti con `dyn Trait`/vtable per VFS/DRM. L'ABI sicura si appoggia su `copy_from_user`/`copy_to_user` con validazione di intervallo, overflow e recupero, avvolta in API tipizzate.

## 3. Protezioni di memoria e recupero dei guasti

W^X vale in kernel e userspace: una pagina non è scrivibile ed eseguibile contemporaneamente, salvo un JIT che cambi il permesso in memoria anonima privata (`libffi`, `ctypes`). Il direct map non è eseguibile; il testo del kernel è RO/X e i dati RO/NX. SMEP, SMAP, UMIP e NX impediscono al kernel di eseguire o leggere memoria utente fuori dalle routine di copia, e le guard page separano stack e mapping critici.

Un guasto in una copia restituisce `-EFAULT` e non abbatte mai il kernel. Le allocazioni nei percorsi del kernel sono fallibili; refcount e pin di page cache, `mmap` condiviso e DMA devono essere esatti; i limiti per processo e oggetto evitano l'esaurimento globale. KASLR e ASLR contano solo se sono attivi e verificati nel codice vigente. Ferrix documenta una VM *higher-half* con W^X, Rux stack da 16 KiB con guard page e OchraOS KASLR/W^X come obiettivi. KPTI e Spectre/Meltdown restano fuori dal MVP di Kavrion e si dichiarano limite.

## 4. Controllo degli accessi: credenziali, capacità e sandbox

Il modello classico assegna credenziali (UID, GID, gruppi supplementari) e capacità che dividono il privilegio di root. I permessi si verificano nel punto d'uso: lettura, scrittura ed esecuzione, proprietario/gruppo/altri, `setuid`/`setgid`, *sticky bit* e capacità. Le *file capabilities* vivono in `security.capability`; l'insieme ambientale le conserva dopo `exec` di file non privilegiati e i *securebits* controllano le transizioni. Segnali, `reboot`, `chroot` e `setpriority` sono autorizzati per UID o capacità.

seccomp BPF esamina numero di syscall e argomenti, con modalità letale; i flag `ro`, `nosuid`, `nodev`, `noexec` e `nosymfollow` restringono un albero; `openat2` con `RESOLVE_*` e `O_NOFOLLOW` limitano le fughe; i namespace isolano mount, UTS, PID, utente, rete e IPC; cgroup2 limita e conteggia; gli LSM forniscono politica obbligatoria. Un flag ignorato non isola nulla.

DragonOS riunisce funzioni cloud (namespace, cgroup2, seccomp, eBPF, kprobe, netns/veth/bridge, nftables, vsock, FUSE) senza DRM/Wayland: ampiezza non equivale a desktop né a isolamento verificato. Ferrix ha progettato i namespace fin dall'inizio, di fronte al costo di aggiungerli su tabelle globali. Gli handle con diritti (vibeOS, Scarlet, Ferrix con nove oggetti) validano un indice in tabella e controllano i diritti a ogni uso. Scarlet traduce Wayland in un processo non privilegiato (`wayland-bridge`) e FTL situa la compatibilità Linux in userspace.

## 5. Isolamento hardware: IOMMU, DMA, avvio e moduli

La IOMMU (VT-d, SMMUv3) traduce indirizzi DMA e confina ogni dispositivo al proprio intervallo; senza di essa, un driver o periferico difettoso corrompe la memoria. Si validano descrittori e lunghezze, i registri passano per liste di consentiti e non ci si fida del DMA. Il kernel valida ACPI, intervalli, checksum e il proprio contratto `BootInfo` (magic e versione), senza fidarsi del loader né eseguire dati. Secure Boot e TPM2 aggiungono firme, PCR e recupero; OVMF con Secure Boot non è una catena di produzione. La frontiera build → artefatto esige toolchain fissata, vendor, SBOM, firme e riproducibilità.

| Modello | Esempi | Isolamento | Costo |
|---|---|---|---|
| driver nel kernel | Linux, Ferrite, Rux; Asterinas con `Driver<B>`/`ClassDevice<C>`/`Attr<D>` | fiducia totale nel driver; TCB grande | prestazioni e semplicità |
| driver in userspace + IOMMU | Ferrix (ring 3 con `Job`), qunix in design, Redox | caduta e riavvio isolati; IOMMU obbligatoria | anelli o IPC, ciclo di vita, ABI dei driver |
| moduli con ABI propria | Kavrion KMA, librerie ELF di Zinnia | fiducia limitata e firmata; non isola la memoria | versione, firma, compatibilità |
| moduli Linux (`.ko`) | fuori dal MVP di Kavrion | eredita il TCB di Linux | KABI completa e portata enorme |

Ferrix porta i driver in *ring 3*: `devmgr` avvia ciascuno come processo con `IoMapping` per BAR, `Interrupt` legata a un `Port`, `Vmo` per DMA con dominio IOMMU e `Channel` verso il kernel; il percorso dati usa anelli condivisi e una porta a campana, e i `Job` permettono di terminare e riavviare un driver bloccato. Asterinas riduce errori di classe con il suo modello di dispositivo tipizzato (bus, dispositivo, classe e attributo sysfs senza *downcast*). Ferrite applica politiche conservative di *bring-up*: blocklist PCI, NVMe in sola lettura fino a verificare entrambe le copie GPT, allowlist di comandi amministrativi e spegnimento ordinato davanti a un panico. La regola nei moduli è ABI propria, versionata, firmata e separata dall'ABI Linux; caricare `.ko` o DKMS è un altro progetto.

## 6. Verifica, fuzzing ed evidenza

La verifica dà priorità a ciò che è piccolo e pericoloso: futex, tabelle delle pagine, timer, allocator e refcount. Kani e CBMC verificano funzioni `unsafe` e refcount; Loom e SPIN modellano protocolli di concorrenza; Miri rileva *undefined behavior* in codice puro; lockdep e controlli di debug sorvegliano la sincronizzazione; il fuzzing copre parser di ELF, cpio, ext4, rete e ACPI. Nessuno dimostra il kernel completo.

L'evidenza si organizza per affermazione: un «verde» senza comando, profilo, accelerazione (KVM o TCG), CPU, RAM, timeout e log non è evidenza, e un test che non può fallire non dimostra nulla, da qui i controlli negativi. Ferrite combina nove suite (ABI, audio, rete, ext4/JBD2, USB, CUDA, lockdep SMP, parser e Loom/Kani), confronto differenziale contro Linux e soak desktop. Rux aggiunge 164 test Kani, 1.190 test di host, 8 scenari Loom, 4 modelli SPIN, Miri notturno, LTP 1.139/1.869, 2.706 casi e 38 divergenze registrate. Ferrix usa cancelli di avvio con controlli negativi, fuzzing e Miri; Asterinas dispone di OSDK, `ktest` e xfstests.

## 7. Caso di studio: Kavrion e X

Kavrion adotta un *framekernel* adattato: un solo spazio di indirizzi, `kernel-core` e `arch/x86_64` come TCB, `unsafe` solo lì con `// SAFETY:` e API sicure, e debito circoscritto in `loader`, copie e `init` di `kernel/src`. Il workspace ha 14 membri con DAG senza cicli; Rust 2024 con toolchain 1.100.0, senza crate esterni salvo `uefi = "=0.42.0"` vendorizzato, senza `unwrap`/`expect`/`todo!`/`unimplemented!` fuori dai test e limiti di 600/800 righe.

| Area | Implementato | Debito o limite |
|---|---|---|
| Memoria | W^X, direct map NX, SMEP/SMAP/UMIP/NX, guard page, guasto utente → `-EFAULT` | KASLR, *higher-half* e hardening del TCB da verificare |
| Accesso | caps v3, ambient, securebits, file caps, seccomp BPF (incl. letale), permessi VFS, `openat2` | ACL/xattr completi per udev/logind/journald; stats cgroup, `SO_PRIORITY`, `RUSAGE_CHILDREN` in rifinitura |
| Isolamento | namespace mnt/UTS, cgroup2, `O_NOFOLLOW` | PID, user, net e IPC, `ptrace` parziale, LSM e sandbox forte fuori dal minimo |
| Hardware | IOMMU/VT-d per BDF in QEMU, descrittori validati, KBI, Secure Boot/TPM2 in OVMF+swtpm | isolamento DMA stretto per dispositivo/driver |
| Moduli | KMA ELF64 `ET_REL` (`.kma.meta`/`.kma.signature`), senza TLS, costruttori né W+X; Ed25519, keyring, revoca, simboli per hash | hardening, formalizzazione e rotazione delle chiavi; KMA-M0 a M3 in QEMU |
| Canali laterali | fuori dal MVP | KPTI e Spectre/Meltdown dichiarati limite |
| Approvvigionamento | toolchain fissata, `uefi` vendorizzato, CSPRNG ChaCha20 (RDRAND/RDSEED), `getrandom` | SBOM, firme e riproducibilità in evoluzione |

KMA si impacchetta come `kavrion-module-<nombre>` (TOML, `modules.dep`, dipendenza di versione); `kavrion-kernel-policy` usa il profilo `kavrion`, offre `arch-compat`, avvisa o blocca DKMS e blocca kernel Linux salvo `--force`. I test coprono systemd 262, NetworkManager, dbus-broker e udev, sandbox con seccomp/namespace/file caps, TPM e Secure Boot in QEMU, KMA con fixture manipolato, fuzzing di parser e Loom/SPIN/Kani/Miri.

Il checklist per consegna esige: (1) copie sicure, `EFAULT`, senza panici né fughe; (2) W^X, guard page, COW, refcount e pin; (3) caps, seccomp e file caps reali, namespace onesti; (4) descrittori e tabelle validati, IOMMU, senza fidarsi di firmware o dispositivo; (5) struct con test di dimensione/offset, `errno` corretto, fuzzing/LTP/differenziale; (6) toolchain pinnata, SBOM/firme, segreti fuori dal repo.

## 8. Limiti aperti

Nessun modello elimina il rischio. Il monolitico paga un TCB grande; il microkernel sposta il costo su IPC e protocolli; il *framekernel* dipende dalla solidità del proprio framework e dal rischio che il TCB cresca. Rust elimina classi di errori di memoria in codice sicuro, non errori logici, di concorrenza, di DMA né di design di `unsafe`; la verifica formale copre modelli e primitive, non il kernel completo. IOMMU, Secure Boot, TPM e isolamento DMA si dimostrano solo su hardware reale; canali laterali e catena di approvvigionamento di solito restano fuori dalla portata iniziale.

## Conclusioni

La sicurezza di un kernel si regge su frontiere esplicite e controlli verificabili: TCB circoscritto con `unsafe` sottoposto ad audit, protezioni di memoria, controllo degli accessi nel punto d'uso, IOMMU e avvio misurato, e verifica con controlli negativi. I progetti credibili pubblicano budget di `unsafe`, test e limiti. In Kavrion i controlli di base sono provati in QEMU; l'isolamento DMA stretto, i namespace restanti, `ptrace`, LSM, canali laterali e la verifica di KASLR/TCB restano come debito dichiarato.

---

*Serie «La frontiera del nucleo»: [indice](../introduccion-y-metodo/) · precedente: [Memoria, processi e IPC — La frontiera del nucleo — IV](../memoria-procesos-e-ipc/) · successivo: [Filesystem e VFS — La frontiera del nucleo — VI](../filesystems-y-vfs/).*
