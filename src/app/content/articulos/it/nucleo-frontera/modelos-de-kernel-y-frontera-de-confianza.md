---
title: "Modelli di organizzazione e frontiera di fiducia — La frontiera del nucleo — II"
description: "Studio comparato dei modelli di kernel —monolitico, microkernel, framekernel, unikernel, ibrido e userspace—, del nucleo di fiducia, handle con diritti, modello a oggetti e trade-off."
keywords: ["progettazione di kernel", "framekernel", "microkernel", "nucleo di fiducia", "budget di unsafe", "handle e diritti", "modello a oggetti", "ABI di userspace", "Kavrion", "Asterinas", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 2
categories: ["Tecnologia", "Ricerca", "Sistemi operativi", "Progettazione di kernel"]
image: "/images/blog/nucleo-frontera-2.webp"
---

# Modelli di organizzazione e frontiera di fiducia — La frontiera del nucleo — II

## Riassunto

Questa parte confronta i modelli di organizzazione —monolitico, microkernel, framekernel, unikernel, ibrido/multi-ABI e userspace kernel— e la frontiera di fiducia che ciascuno fissa. Si dettagliano il framekernel e le sue condizioni, la separazione tra ABI di userspace e KABI, il TCB e il budget di `unsafe`, gli handle con diritti, il modello a oggetti e i trade-off tra prestazioni, isolamento e verificabilità. Dati esterni: istantanea 2026-12-18; Kavrion: taglio 2026-12-20.

## 1. Modelli di organizzazione

I modelli descrivono dove vivono i servizi e dove ricade il privilegio; non sono tipi puri, ma ordinano le domande su isolamento, prestazioni e TCB.

| Modello | Organizzazione | Vantaggi | Costi | Esempi |
|---|---|---|---|---|
| Monolitico | Servizi e driver con spazio e privilegi condivisi | Chiamate dirette, prestazioni, avvio semplice | TCB grande; un driver difettoso influisce su tutto | Linux, BSD, Ferrite, Rux |
| Microkernel | Solo IPC, pianificazione e memoria nel kernel; driver e FS in userspace | Isolamento e riavvio dei servizi | Costo dell'IPC, cambi di contesto, protocolli | seL4, Redox, QNX |
| Framekernel | Un solo spazio di indirizzi; un framework (TCB) incapsula l'`unsafe`; servizi in Rust sicuro | Prestazioni vicine al monolitico, TCB piccolo, API sicure | Disciplina di API e dipendenze; rischio di TCB crescente | Asterinas, Kavrion |
| Unikernel | Kernel e applicazione in un'unica immagine | Dimensione e superficie minime | Non esegue userspace generale né desktop | MirageOS, app specializzate |
| Ibrido / multi-ABI | Nucleo comune con personalità per più ABI | Riusa oggetti tra ABI | Traduzione e test moltiplicati | Scarlet, Windows NT, strati di compatibilità |
| Userspace kernel | Lo strato di compatibilità gira su un altro kernel | Isolamento e portabilità | Dipendenza dall'host; prestazioni e hardware limitati | gVisor, WSL1, FTL |

Nel confronto, Ferrite e Rux sono monolitici in Rust; Ferrix sposta i driver in ring 3 con IOMMU; Asterinas e Kavrion sono framekernel; Zinnia è modulare con driver ELF; Scarlet è multi-ABI con oggetti comuni; justOS è monolitico con FS e GUI propri; Redox è microkernel; FTL separa lo strato Linux in userspace. La famiglia non determina da sola isolamento né verificabilità.

## 2. Framekernel: framework minimo e servizi sicuri

Il framekernel cerca l'equilibrio tra monolitico e microkernel: un unico spazio di indirizzi evita il costo dell'IPC nei percorsi caldi —syscall, page fault, rete, VFS— e un framework concentra le operazioni intrinsecamente insicure che formano il TCB: tabelle delle pagine, ingresso e uscita da CPU, cambio di contesto, interruzioni, MMIO, DMA, sincronizzazione di basso livello e copia da e verso l'utente. I servizi (VFS, driver, rete, pianificazione) usano Rust sicuro sopra le API del framework.

Dipende da quattro condizioni: solidità (le API sicure non devono permettere comportamento indefinito da codice sicuro), espressività (devono bastare per driver e servizi reali senza uscire dal framework), minimalismo (nulla nel TCB se può vivere fuori) ed efficienza (senza copie o indirezioni inutili). Il rischio principale è la crescita del TCB per comodità o per fuga di tipi interni; si controlla con liste di autorizzati, `#![forbid(unsafe_code)]`, contratti `// SAFETY:` e verifica formale. Se un servizio ha bisogno di un puntatore grezzo o di `unsafe`, il framework non è espressivo o il servizio è mal posizionato.

Asterinas è il riferimento pubblico: il suo framework OSTD concentra l'`unsafe` e si aggira attorno al 14 % del codice (articolo ATC'25 raccolto nell'istantanea), con servizi e driver in Rust sicuro, più di 240 syscall, quattro architetture, 250k+ righe e strumenti OSDK/ktest.

## 3. ABI di userspace, KABI e strategie di compatibilità

L'ABI di userspace è il contratto per eseguire binari: numeri di syscall, convenzione di chiamata, strutture, `errno`, flag, ioctl, `/proc`, `/sys`, netlink, ELF, segnali e futex. Il KABI interno di Linux —strutture, simboli esportati e moduli `.ko`— è instabile e non va emulato. Un kernel può reimplementare quell'ABI senza codice di Linux e lo si verifica eseguendo programmi reali: glibc, systemd, NetworkManager, Mesa e compositor.

| Strategia | Meccanismo | Esempi | Rischio |
|---|---|---|---|
| Reimplementazione diretta delle syscall | Interfaccia Linux nativa su oggetti propri | Kavrion, Ferrite, Rux, Asterinas | Superficie ampia; semantica con sfumature |
| Traduzione in oggetti nativi | Ogni syscall Linux viene tradotta in primitive proprie | justOS, Scarlet | Doppio modello mentale; flag ed errori |
| Strato di personalità | Modulo ABI separato dal nucleo | Scarlet (`abi-*`) | Più test per ABI; limiti tra strati |
| ABI come specifica generata | Tabelle derivate da header o fonti Linux e test differenziali | rukernel (design) | Dipendenza dalla fonte; verifica incompleta |
| Libc propria e port | Userland proprio | Ferrix (`ferrousli`), Redox (`relibc`) | Non esegue binari esistenti senza più lavoro |

La politica degli errori fa parte del contratto: `-ENOSYS` per ciò che non è implementato, mai un falso successo; uno stub corretto ha semantica sufficiente e verificata, e un'approssimazione pericolosa restituisce valori plausibili senza comportamento reale. Ogni divergenza deliberata rispetto a Linux si registra con motivo, impatto, test interessati e data. Non si falsifica `uname` né la versione per calmare i controlli di userspace; se uno esige una versione, si documenta l'eccezione. Caricare `.ko` o DKMS tramite un LinuxKPI è l'antipattern del KABI «per poi». Il multi-ABI non implica KABI: Scarlet condivide oggetti tra ABI nativa, Linux parziale, Android e xv6 con strati di personalità.

## 4. Nucleo di fiducia e budget di unsafe

Il TCB deve includere solo l'indispensabile per la sicurezza: tabelle delle pagine e TLB; cambio di contesto e ingresso e uscita delle interruzioni; sincronizzazione di basso livello (spinlock, atomici, barriere); MMIO e DMA; copia da e verso l'utente con validazione; caricamento di moduli e verifica delle firme; avvio precoce e passaggio a `init`. VFS, rete, driver di protocollo, politica di pianificazione, syscall e sicurezza di alto livello possono e devono restare fuori. Il framekernel rende operativa questa ripartizione.

Il budget di `unsafe` si dimostra con meccanismi: `#![forbid(unsafe_code)]` fuori da una lista verificata, cancelli di macchina che falliscono se compare `unsafe` altrove, misurazione delle righe `unsafe` sul totale e contratti `// SAFETY:`. La disciplina culturale ha bisogno di cancelli meccanici per non erodersi. Rux dichiara 4.427 righe `unsafe` su 382.803 (1,16 %), in 21 file verificati, 412 file con `#![forbid(unsafe_code)]`, 164 test Kani, modelli Loom/SPIN, Miri notturno e 38 divergenze registrate. Ferrix assegna anelli e ruoli ai file, proibisce `#[path]` e `#[cfg(target_arch)]` fuori da `arch/`, limita il MMIO con allowlist e sposta la logica pura in `src/lib/` per fuzz, Miri e Loom. Ferrite combina nove suite (ABI differenziale, audio, rete, ext4/JBD2, USB, CUDA, lockdep SMP, parser, Loom/Kani) in ~60k righe di kernel `#![no_std]` x86_64, loader UEFI e vDSO. Asterinas situa ~14 % del codice in OSTD; vibeOS mantiene 739 KiB di kernel e 10,8 MiB di immagine senza crate di terze parti.

La verifica formale si privilegia dove un guasto è catastrofico e difficile da riprodurre: futex, mutex con eredità di priorità, tabelle delle pagine, timer e allocatori, non il kernel intero. L'evidenza copre anche il comportamento osservabile: ABI differenziale, suite in guest, controlli negativi e soak. Zinnia avverte che meno `unsafe` non equivale a sicurezza: sincronizzazione, scheduler, memoria virtuale e DMA restano delicati; il suo passaggio a C23 (2026-10-21) ha inoltre documentato l'attrito di Cargo e rustc con moduli condivisi e target personalizzati.

## 5. Handle, diritti e modello a oggetti

Il modello a oggetti tipo handle con diritti sostituisce i puntatori globali con riferimenti circoscritti e verificabili. Ogni oggetto è referenziato tramite un handle validato in una tabella per processo; ogni operazione verifica i diritti nell'uso; `fork` ed `exec` definiscono cosa si condivide e cosa si chiude; i diritti si delegano, non si elevano.

| Oggetto | Contenuto | Diritti tipici |
|---|---|---|
| `Process` | Spazio di indirizzi, handle, credenziali | `SIGNAL`, `WAIT`, `VM`, `SPAWN` |
| `Thread` | Contesto, stack, TLS | `SIGNAL`, `JOIN` |
| `VmObject` | Pagine, flag di mappatura | `READ`, `WRITE`, `EXEC`, `MAP` |
| `Channel` | Coda di messaggi e handle | `SEND`, `RECV`, `CLOSE` |
| `File` | Inode, offset, flag | `READ`, `WRITE`, `SEEK`, `IOCTL` |
| `Socket` | Protocollo, code | `CONNECT`, `BIND`, `SEND`, `RECV` |
| `Device` | Bus, risorse, IRQ | `MMIO`, `DMA`, `IRQ` |
| `Secret` | Chiave o archivio | `USE`, `ROTATE` |

Ferrix definisce nove oggetti nativi (`Vmo`, `AddressSpace`, `Channel`, `Port`, `Interrupt`, `IoMapping`, `Task`, `Process`, `Job`) per driver in ring 3: `devmgr` avvia il driver in un processo con `IoMapping` per BAR, `Interrupt` collegata a `Port`, `Vmo` per DMA con dominio IOMMU e `Channel` verso il kernel; il percorso dati usa anelli di descrittori in un `Vmo` condiviso e una porta a campana, e un `Job` permette di terminare e riavviare un driver bloccato. IOMMU non è opzionale in quel modello. Scarlet usa handle con diritti e oggetti comuni tra personalità; vibeOS, handle con diritti e compositor proprio; Ferrite e Rux, descrittori POSIX; Zinnia, fd POSIX con moduli ELF; justOS, fd propri.

Nella frontiera ABI, Ferrite, Scarlet e Rux tipizzano la UAPI: strutture con tipi forti invece di `usize` magici, `#[repr(C)]` con test di dimensione, offset e allineamento, un'unica conversione di `errno` interno in `-errno`, e una frontiera C pulita per moduli senza tipi Rust, `Result`, trait né allocator interni. Distribuire numeri e layout nel codice produce divergenze silenziose con glibc o systemd.

## 6. Trade-off tra prestazioni, isolamento e verificabilità

Ogni modello assegna costi diversi. Il monolitico ottiene prestazioni per chiamate dirette e avvio semplice, con TCB grande ed effetto di un driver difettoso su tutto il kernel. Il microkernel guadagna isolamento e riavvio dei servizi in cambio di IPC, cambi di contesto e protocolli; senza budget di IPC, le prestazioni degradano. Il framekernel cerca prestazioni vicine al monolitico con TCB circoscritto, soggetto a solidità ed espressività del framework e al fatto che il TCB non cresca. L'unikernel riduce la superficie al prezzo di non eseguire userspace generale. L'ibrido multi-ABI riusa oggetti e isola personalità, ma moltiplica traduzione e test. L'userspace kernel offre isolamento e portabilità, con dipendenza dall'host e limiti di prestazioni e hardware; FTL, WSL1 e Trames non sono kernel bare-metal.

I driver concentrano il trade-off. Ferrite e Rux li integrano nel kernel; Ferrix li isola in ring 3 con IOMMU ed esige ABI, ciclo di vita e politiche di riavvio; Asterinas usa un modello di dispositivo tipizzato (`Driver<B>`, `ClassDevice<C>`, `Attr<D>`); Zinnia carica moduli ELF condivisi e paga quella flessibilità in strumenti e stack grandi. La verifica è un'altra dimensione: Rux combina monolitico e verifica formale, e un TCB piccolo non esime da test semantici di ABI, concorrenza né prestazioni.

## 7. Caso di studio: Kavrion e X

Kavrion, con la distribuzione X, adotta un framekernel adattato (taglio 2026-12-20). Situa il TCB in `kernel-core` e `arch/x86_64`: MMU e paginazione, IRQ, DMA, contesto, sincronizzazione di basso livello, MMIO, primitive di CPU, timer, loader KMA e copie utente (`user_space`). È l'unico luogo con `unsafe`, con blocchi `// SAFETY:` e API sicure attorno. Syscall, processi, VFS e filesystem, rete, driver, DRM, pianificazione e sicurezza usano Rust sicuro; `libs/*` (`ext4-ro`, `free-list-alloc`) sono librerie pure con test host; KMA è un'ABI di moduli propria.

Le regole dure cercano di impedire l'erosione del framework: Rust 2024, toolchain fissata a 1.100.0, `no_std` + `alloc`, zero crate esterni nel kernel salvo lo stub UEFI con `uefi = "=0.42.0"` vendorizzato, divieto di `unwrap()`, `expect()` e macro `todo!()`/`unimplemented!()` fuori dai test, errori tipizzati (`Result`, `NotSupported`), limiti di 600 righe per file (morbido) e 800 (duro), e `unsafe` solo nel TCB con debito circoscritto in loader, copie e init di `kernel/src`. Si proibisce la logica di un compositor concreto (Hyprland, wlroots) nel kernel o nell'immagine base.

Il workspace ha 14 membri e un DAG verificato con `cargo metadata`: solo `kernel` compone servizi; `kernel-abi` e `kernel-boot` non dipendono da nulla; `kernel-core` dipende da entrambi; `kernel-fs`, `kernel-net` e `kernel-drivers` da abi e core; `kernel-gfx` e `kernel-libs` non dipendono da nulla; `kernel-user` da abi; nessuna libreria dipende dal kernel né dall'hardware.

Il modello a oggetti distingue otto tipi con diritti (`Process`, `Thread`, `VmObject`, `Channel`, `File`, `Socket`, `Device`, `Secret`), ma l'ABI Linux usa descrittori POSIX e tabelle per processo; il design guida KMA, memoria condivisa e un eventuale isolamento dei driver. Frontiere: copie utente con `EFAULT` e guasti recuperabili; IOMMU/VT-d per BDF e validazione dei descrittori, con isolamento DMA rigoroso in evoluzione; parser limitati; ACPI e checksum; KMA con firma Ed25519, versione e simboli limitati. Limiti: driver nel kernel con KMA, ring 3 a lungo termine, focus storico UP e SMP in evoluzione, e solo namespace di mount e UTS (il resto, `EINVAL` o `ENOSYS`).

Kavrion combina TCB separato, ABI Linux ampia e smoke Wayland generico; Asterinas ha DRM e modello di dispositivo più maturi ma Wayland aperto (issue #4070; dma-buf/PRIME PR #4518). Rux e Ferrite hanno budget e suite più sviluppati; Ferrix isola i driver in ring 3 e Zinnia esegue Wayland e X11 su hardware reale.

## Conclusioni

Il modello fissa dove si concentra il privilegio e con esso il TCB e il costo di comunicazione. Il framekernel equilibra un solo spazio di indirizzi, un framework con `unsafe` circoscritto e servizi sicuri, condizionato a solidità ed espressività delle sue API, al minimalismo e a cancelli contro la crescita del TCB. ABI di userspace e KABI sono problemi distinti; la compatibilità Linux e il multi-ABI non esigono di caricare moduli di Linux. Gli handle con diritti, la UAPI tipizzata e la registrazione delle divergenze riducono classi di errori, ma non sostituiscono la verifica di semantica, concorrenza e prestazioni. L'evidenza comparata mostra che nessun modello elimina i guasti da solo; le decisioni si validano con misurazioni.

---

*Serie «La frontiera del nucleo»: [indice](../introduccion-y-metodo/) · precedente: [Progettazione di kernel: quadro di analisi e metodo — La frontiera del nucleo — I](../introduccion-y-metodo/) · successivo: [ABI, syscall e compatibilità — La frontiera del nucleo — III](../abi-syscalls-y-compatibilidad/).*
