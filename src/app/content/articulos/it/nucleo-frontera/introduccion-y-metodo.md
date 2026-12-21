---
title: "Progettazione di kernel: quadro di analisi e metodo — La frontiera del nucleo — I"
description: "Rassegna della progettazione di kernel: definizione e frontiera userspace-kernel, criteri di valutazione ABI, TCB ed evidenza, panorama dei modelli, metodo delle fonti e limiti."
keywords: ["progettazione di kernel", "frontiera userspace-kernel", "ABI di userspace", "KABI", "TCB", "framekernel", "metodologia di ricerca", "livelli di evidenza", "sistemi operativi", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 1
categories: ["Tecnologia", "Ricerca", "Sistemi operativi", "Progettazione di kernel"]
image: "/images/blog/nucleo-frontera-1.webp"
---

# Progettazione di kernel: quadro di analisi e metodo — La frontiera del nucleo — I

## Riassunto

Questa prima parte stabilisce il quadro di analisi: cos'è un kernel, quali funzioni minime assume e perché la frontiera userspace-kernel concentra il rischio. Si definiscono tre criteri —contratto ABI osservabile, TCB piccolo e ispezionabile, ed evidenza riproducibile—, si riassume il panorama dei modelli e si descrive il metodo con fonti A, B e C, livelli E1–E5 e misurazioni contestualizzate. Si dichiarano i limiti e si presentano Kavrion e X come caso di studio circoscritto.

## 1. Definizione e funzioni del kernel

Un kernel è il software privilegiato che fa da intermediario tra hardware e processi utente. Non si limita a eseguire syscall: determina cosa può osservare e modificare ogni processo, come si ripartisce la CPU, quale memoria è visibile e quali operazioni attraversano il privilegio. Da qui derivano cinque funzioni minime:

- **isolamento e multiplexazione della CPU**: pianificazione, cambio di contesto, interruzioni e timer;
- **gestione della memoria**: traduzione degli indirizzi virtuali, protezione degli spazi, allocazione e recupero delle pagine;
- **comunicazione con l'esterno**: syscall, segnali, IPC, socket, file e dispositivi;
- **controllo d'accesso**: credenziali, capacità, permessi e isolamento tra processi e container;
- **avvio e spegnimento**: firmware, caricamento del kernel, initramfs, `init` e transizione a userspace.

Queste funzioni sono indipendenti dal linguaggio e dal modello di organizzazione; conviene valutare cosa garantisce ciascun design prima di come lo implementa.

## 2. La frontiera userspace-kernel come superficie non affidabile

La frontiera critica è userspace → kernel. Ogni dato che la attraversa proviene da codice senza privilegi ed è non affidabile: puntatori, lunghezze, descrittori, strutture ABI, messaggi di rete e dati di dispositivi. Un design sicuro riduce le operazioni che attraversano la frontiera ed esplicita le sue regole: copie da e verso l'utente con controllo di intervallo e overflow, errori recuperabili (`EFAULT`), page fault utente che terminano il processo e non il kernel, e limiti per processo o oggetto.

Altre cinque frontiere completano l'analisi: kernel → hardware (DMA senza IOMMU né validazione dei descrittori), rete → kernel (parser limitati), firmware → kernel (ACPI e checksum, dati non eseguibili), build → artefatto (toolchain fissata, SBOM e firme) e moduli → kernel (ABI propria, versione, firma e privilegio minimo). La parte V le sviluppa.

## 3. Criteri di valutazione: ABI, TCB ed evidenza

La serie valuta i kernel con tre criteri indipendenti dal linguaggio e dalla popolarità.

**Contratto ABI osservabile.** L'ABI di userspace permette di eseguire binari esistenti: numeri di syscall, convenzione di chiamata, layout, `errno`, flag, ioctl, semantica di `/proc` e `/sys`, netlink, ELF, segnali e futex. Si misura eseguendo programmi reali —glibc, bash, coreutils, systemd, NetworkManager, xpm, Mesa, compositor—, non solo tabelle. Il KABI interno di Linux (strutture, simboli e moduli `.ko`) è instabile e un altro obiettivo: l'ABI di userspace può essere reimplementata senza codice di Linux. La valutazione esige `-ENOSYS` per ciò che non è implementato, distinguere uno stub corretto da un'approssimazione pericolosa, registrare ogni divergenza con motivo, impatto, test e data, e non falsificare `uname` né le versioni.

**Nucleo di fiducia piccolo e ispezionabile.** Il TCB è il codice la cui correttezza è necessaria per la sicurezza. Il criterio esige di mostrare dove vive l'`unsafe`, quali API sicure lo avvolgono, quali cancelli automatici impediscono la sua espansione, quanto pesa e quali parti hanno verifica formale o modelli di concorrenza. Un TCB ridotto necessita di API solide e controllo meccanico per essere una garanzia.

**Evidenza riproducibile.** Ogni affermazione forte deve potersi ricondurre a un log, comando o test. Un «verde» senza profilo, accelerazione (KVM o TCG), CPU, memoria, timeout e registro non è evidenza. Si usano controlli negativi (rompere il controllo e confermare che fallisce) e la scala della sezione 5.

## 4. Panorama dei modelli di organizzazione

Sei famiglie riassumono i design; la tabella raccoglie organizzazione, costi ed esempi, e la parte II sviluppa modelli, TCB, handle con diritti e trade-off.

| Modello | Organizzazione | Vantaggi | Costi | Esempi |
|---|---|---|---|---|
| Monolitico | Servizi e driver condividono spazio e privilegi | Chiamate dirette, prestazioni, avvio semplice | TCB grande; un driver difettoso influisce su tutto | Linux, BSD, Ferrite, Rux |
| Microkernel | Solo IPC, scheduling e memoria nel kernel; driver e FS in userspace | Isolamento e riavvio dei servizi | Costo dell'IPC, cambi di contesto, protocolli | seL4, Redox, QNX |
| Framekernel | Un solo spazio di indirizzi; un framework incapsula l'`unsafe`; servizi in Rust sicuro | Prestazioni vicine al monolitico, TCB circoscritto, API sicure | Disciplina di API e dipendenze; rischio di TCB crescente | Asterinas, Kavrion |
| Unikernel | Kernel e applicazione collegati in un'unica immagine | Dimensione e superficie minime | Non esegue userspace generale né desktop | MirageOS, app specializzate |
| Ibrido / multi-ABI | Nucleo comune con personalità per più ABI | Riusa oggetti tra ABI | Traduzione e test moltiplicati | Scarlet, Windows NT |
| Userspace kernel | Lo strato di compatibilità gira su un altro kernel | Isolamento e portabilità | Dipendenza dall'host; prestazioni e hardware limitati | gVisor, WSL1, FTL |

I progetti reali occupano posizioni intermedie: Ferrix mantiene un kernel monolitico ma sposta i driver in ring 3 con IOMMU; Asterinas e Kavrion adottano il framekernel; Zinnia è modulare con driver ELF; Scarlet combina un nucleo nativo con personalità Linux, Android e xv6 su oggetti comuni. La classificazione è orientativa.

## 5. Metodo, fonti e livelli di evidenza

Il compendio separa tre tipi di fonte e due piani: il caso locale e la ricerca pubblica comparata.

| Livello | Fonte | Uso | Precauzioni |
|---|---|---|---|
| A | Codice, documentazione e misurazioni locali riproducibili | Architettura, meccanismi, comandi, limiti, dimensioni e test | La documentazione può essere obsoleta; indicare data, profilo, accelerazione e comando |
| B | Repository, documentazione pubblica, release e checklist | Matrice comparativa, pattern, lezioni e requisiti Wayland/DRM | Cifre autodichiarate; confrontare con test, release e log; verificare la licenza |
| C | Riassunti secondari, stampa e discussioni | Scoperta iniziale | Non usare come evidenza unica di capacità o prestazioni |

Per il caso locale si è letta la documentazione di autorità (architettura, design per sottosistema, standard, roadmap, ADR) e quella di ogni componente; si è esaminato il codice quando una cifra o un comportamento critico lo richiedeva; si sono esaminati comandi, log, artefatti e date dei test; si sono contati i file `.rs` escludendo `target/`, `.git/`, `vendor/`, `.local/` e strumenti con workspace proprio; e si sono misurati binari e immagini con `stat`. Il conteggio usa righe di file —test inline e commenti inclusi— ed è datato. La dimensione dell'ISO include kernel live, initramfs, rootfs squashfs, bootloader e metadati, e varia con profilo, cache e data; un initramfs ufficiale di 13 KiB non si confronta con un live di Arch di ~236 MiB.

Nelle prestazioni si usano `Startup finished in ...` di systemd e il tempo reale fino al login nel log seriale; si separano kernel/initramfs e userspace, e firmware e stub si misurano con marcatori precoci. Ogni misurazione indica profilo, release/debug, KVM/TCG, CPU, RAM e rootfs. Il confronto con Linux esige lo stesso hardware, rootfs e servizi, separando userspace puro da kernel+init+userspace.

Per i progetti esterni si è combinata la scoperta per parole chiave (`rust kernel linux abi compatible`, `wayland kernel language:Rust`), la lettura dei README, la verifica di identità, licenza e branch predefinito (rilevante in riscritture come Zinnia), la documentazione primaria (`ARCHITECTURE`, `TESTING`, `ROADMAP`, `BENCHMARKS`, issue e PR), l'ispezione dell'albero, la classificazione in Tier A, Tier B o adiacente, e l'estrazione di lezioni.

I criteri di qualità sono triangolazione (codice, log o documentazione; negli esterni, README più test o release), tracciabilità (ogni cifra rimanda a una fonte; ciò che non è verificato viene contrassegnato), separazione dei livelli (origine esplicita), attualità (istantanea datata) e neutralità (anche limiti e fallimenti).

| Livello | Definizione ed esempio | Fiducia |
|---|---|---|
| E1 | Misurato localmente e riproducibile con log, come `Startup finished in 3,8 s` in una VM | Alta per quell'ambiente; non generalizzabile |
| E2 | Test verde nel repository, come 2797 del workspace o 729 di `mkxiso` | Alta per ciò che copre; può non coprire l'integrazione reale |
| E3 | Documentato senza log, come righe o dimensione del binario in un README | Media; verificare nel codice o nell'artefatto |
| E4 | Dichiarazione esterna di capacità, come «esegue GNOME Wayland» in un README senza log | Bassa fino a verifica di release o test |
| E5 | Voce o riassunto secondario | Molto bassa; solo scoperta |

Le cifre locali si etichettano con data e contesto E1–E3; quelle esterne, come E3 o E4 salvo evidenza pubblica forte. La popolarità non misura la rilevanza tecnica: progetti piccoli dell'istantanea apportano pratiche concrete.

## 6. Limiti, comparabilità e aggiornamento

Il taglio di Kavrion e X è del 2026-12-20; quello dei progetti esterni, del 2026-12-18. Entrambi gli alberi cambiano, per cui dimensione, prestazioni e stelle possono diventare obsoleti. Non si sono eseguiti nuovi test: si raccolgono risultati esistenti e si misurano dimensioni di albero e artefatti. Non si è nemmeno clonato ed eseguito ogni progetto esterno; le capacità autodichiarate si confrontano con fonti primarie, test, release e limiti espliciti, ma le tabelle sono orientative, non audit legali.

La comparabilità è limitata: i criteri di «kernel», «userland» e «supporta Wayland» variano, e le metriche di righe dipendono dal fatto che includano test, commenti o strumenti. Le licenze si riassumono in SPDX secondo i metadati; prima di riutilizzare codice bisogna rivedere `LICENSE` e `NOTICE`. Non si pubblicano segreti né dati di infrastruttura.

L'aggiornamento è una procedura fissa: rilevare un cambiamento di architettura, prestazioni, test, release o stato; correggere la cifra nel documento tematico; aggiungere data e comando; aggiornare stato e rischi; rivedere i link; e registrare nuove fonti con data. Un'affermazione è verificata quando esistono procedura riproducibile, ambiente e log, un test che fallisce se la funzionalità si rompe —idealmente con controllo negativo—, limitazioni scritte e, negli esterni, fonte primaria con test o release.

## 7. Caso di studio: Kavrion e X

Kavrion e la distribuzione X sono un caso di studio circoscritto, con dati misurati localmente e limiti propri. Non sono il tema unico né il quadro di giudizio per altri progetti; i criteri si applicano anche a Linux, BSD, seL4, QNX, Redox, Asterinas, Ferrix, Ferrite, Rux, Zinnia, Scarlet e justOS.

| Aspetto | Dati dell'istantanea 2026-12-20 |
|---|---|
| Kernel | Kavrion, scritto in Rust |
| Modello | Framekernel: un solo spazio di indirizzi; TCB in `kernel-core` e `arch/x86_64`; servizi in Rust sicuro |
| Contratto | ABI di userspace Linux x86_64; non implementa il KABI interno di Linux né carica moduli `.ko` |
| Distribuzione | X |

La comparazione con altri progetti si basa su fonti pubbliche; le affermazioni su Kavrion, su codice, documentazione e misurazioni locali. Il caso illustra decisioni con evidenza locale e non estrapola conclusioni a tutti i kernel. Le parti successive sviluppano ogni strato del design e chiudono con stato dell'arte, pattern e agenda.

## Conclusioni

Il quadro proposto separa tre domande che di solito si mescolano: quale contratto offre il kernel a userspace, quale codice deve essere corretto per sostenere la sicurezza e quale evidenza sostiene ogni affermazione. La frontiera userspace-kernel è il punto di maggior rischio e il criterio pratico per giudicare i design: un TCB ridotto esige API sicure solide ed espressive, e un'ABI ampia esige eseguire programmi reali con semantica corretta. Il metodo delle fonti A/B/C, i livelli E1–E5 e le misurazioni contestualizzate confrontano progetti con maturità disuguale senza trasformare cifre autodichiarate in fatti. I limiti sono espliciti: istantanea datata, assenza di nuove campagne di test e comparabilità parziale. La parte II entra nei modelli di organizzazione, nella frontiera di fiducia, negli handle con diritti e nei loro trade-off.

**Parti della serie**

1. [Progettazione di kernel: quadro di analisi e metodo — La frontiera del nucleo — I](../introduccion-y-metodo/) — Cos'è un kernel, quali problemi risolve, con quali criteri si valuta e come si è investigato; ambito e metodo della serie.
2. [Modelli di organizzazione e frontiera di fiducia — La frontiera del nucleo — II](../modelos-de-kernel-y-frontera-de-confianza/) — Confronto dei modelli di organizzazione, nucleo di fiducia, handle e diritti, e trade-off tra prestazioni, isolamento e verificabilità.
3. [ABI, syscall e compatibilità — La frontiera del nucleo — III](../abi-syscalls-y-compatibilidad/) — Cos'è l'ABI di userspace, come si implementa il contratto Linux x86_64, livelli L0–L6, ENOSYS onesto e verifica della compatibilità.
4. [Memoria, processi e IPC — La frontiera del nucleo — IV](../memoria-procesos-e-ipc/) — Memoria fisica e virtuale, page cache, processi e thread, segnali, pianificazione, IPC e meccanismi di isolamento.
5. [Sicurezza e isolamento — La frontiera del nucleo — V](../seguridad-y-aislamiento/) — Modello di minacce, TCB e unsafe, protezioni della memoria, controllo d'accesso, IOMMU e metodi di verifica.
6. [Filesystem e VFS — La frontiera del nucleo — VI](../filesystems-y-vfs/) — VFS, risoluzione dei percorsi e mount, ext4, tmpfs, overlay, consistenza, page cache, permessi e notifiche.
7. [Rete, driver e hardware — La frontiera del nucleo — VII](../red-drivers-y-hardware/) — Pila di rete e TCP/IP, DHCP e netlink, modelli di driver, moduli KMA, IOMMU/DMA e test hardware.
8. [Grafica e sessione Wayland — La frontiera del nucleo — VIII](../graficos-y-wayland/) — DRM/KMS, GEM, evdev, Mesa llvmpipe, sessione Wayland, requisiti di desktop e confronto tra kernel.
9. [Avvio, pacchettizzazione e ciclo di vita — La frontiera del nucleo — IX](../arranque-empaquetado-e-instalacion/) — UEFI, initramfs, formati di immagine, pacchettizzazione, installer, ISO in linea, aggiornamento e ciclo di vita.
10. [Dimensioni, prestazioni e validazione — La frontiera del nucleo — X](../tamanos-rendimiento-y-validacion/) — Misurazione di dimensioni, avvio e prestazioni; piramide dei test, ABI differenziale, fuzzing e riproducibilità.
11. [Stato dell'arte: kernel in Rust — La frontiera del nucleo — XI](../estado-del-arte-kernels-rust/) — Ferrix, Ferrite, Rux, Zinnia, Asterinas, Scarlet, justOS e altri: confronto, lezioni e lacune per eseguire desktop.
12. [Pattern, rischi e agenda aperta — La frontiera del nucleo — XII](../patrones-riesgos-y-agenda/) — Pattern e antipattern, rischi aperti, agenda di ricerca, glossario, licenze e conclusioni.

---

*Serie «La frontiera del nucleo»: [indice](../introduccion-y-metodo/) · successivo: [Modelli di organizzazione e frontiera di fiducia — La frontiera del nucleo — II](../modelos-de-kernel-y-frontera-de-confianza/).*
