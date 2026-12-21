---
title: "Rete, driver e hardware — La frontiera del nucleo — VII"
description: "Analisi della pila di rete a livelli, TCP, DHCP, netlink, AF_UNIX, i modelli di driver, PCIe, virtio, IOMMU/DMA, test e il caso Kavrion."
keywords: ["pila di rete", "TCP/IP", "netlink", "AF_UNIX", "DHCP", "modelli di driver", "IOMMU", "DMA", "PCIe", "virtio", "KMA", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 7
categories: ["Tecnologia", "Ricerca", "Sistemi operativi", "Rete e driver"]
image: "/images/blog/nucleo-frontera-7.webp"
---

# Rete, driver e hardware — La frontiera del nucleo — VII

## Riassunto

Questa parte esamina la pila di rete e il modello di driver come frontiere tra userspace e hardware: livelli di collegamento, rete, trasporto, socket e configurazione; requisiti di TCP; DHCP, netlink, AF_UNIX e validazione dei parser. Confronta quattro modelli di driver (kernel, userspace con IOMMU, moduli con ABI propria, dispositivo tipizzato), bus PCIe, virtio, NVMe, xHCI, AHCI, ACPI/AML e TPM 2.0, isolamento DMA e test. Il confronto esterno usa l'istantanea del 2026-12-18; il caso Kavrion, il taglio del 2026-12-20.

## 1. Pila di rete a livelli

La pila separa le responsabilità affinché ogni livello validi il proprio input e offra un contratto stabile a quello superiore. Ogni interfaccia ha `ifindex`, flag, code, MAC e attributi in `sysfs`; la FIB e la cache ARP collegano IP con i vicini.

| Livello | Responsabilità | Interfaccia ed esempi |
|---|---|---|
| Collegamento | Trame, loopback, vicini, NIC | `lo`/`eth0`, ARP, virtio-net, e1000e, r8169; `ifindex`, flag, `uevent` |
| Rete | Indirizzamento, route, ICMP | IPv4, ICMP, frammentazione/riassemblaggio, FIB, netlink |
| Trasporto | Consegna end-to-end | UDP; TCP con stati, ritrasmissione e finestra |
| Socket | Contratto con userspace | `AF_INET`, `AF_UNIX`, `AF_NETLINK`; `SO_*`, timeout, `sendmsg`/`recvmsg` |
| Configurazione | Indirizzo, route e DNS | Client DHCP, NetworkManager, `/etc/resolv.conf` |

Le NIC virtuali e fisiche differiscono per interruzioni, code e memoria; il loopback conserva la consegna locale. I monolitici (Linux, BSD, Ferrite, Rux) integrano la pila completa; i microkernel spostano protocolli o driver in userspace. DragonOS privilegia netns, `veth`, bridge e `nftables`; quelli desktop, socket e DNS. Ferrite e Ferrix dichiarano rete con `curl` HTTPS, `git clone` e `sshd`; Ferrix aggiunge la NIC fisica.

## 2. Requisiti funzionali di TCP

L'handshake iniziale e `send` non costituiscono TCP. Il contratto osservabile include l'apertura (SYN, SYN-ACK, ACK), la chiusura ordinata (`FIN_WAIT_*`, `CLOSE_WAIT`, `TIME_WAIT`) e RST. La macchina a stati coordina sequenze, ACK cumulativi, ritrasmissione per timeout (RTO) con RTT stimato, fast retransmit, riassemblaggio fuori ordine e buffer di ricezione. La finestra del peer, `window scaling` e un controllo di congestione di base limitano il volume in volo; `SO_SNDBUF`/`SO_RCVBUF` e i timeout lo espongono. `TCP_NODELAY`, keepalive, `MSG_PEEK` e `shutdown(SHUT_*)` fanno parte dell'ABI.

Anche gli errori: ICMP unreachable riflesso sul socket, timeout, `EADDRINUSE`, `ECONNREFUSED`, `ECONNRESET` e `EPIPE`. Lato server, `bind`, `listen` e `accept`/`accept4` richiedono backlog e indirizzi corretti. La validazione richiede perdita, latenza e riordino simulati, connessioni concorrenti, trasferimenti grandi con SHA-256, chiusura brusca e `TIME_WAIT`. Ferrite integra la rete nella sua suite ABI differenziale; Rux dichiara AF_UNIX, netlink, binder e io_uring; DragonOS copre netns e nftables, ma l'ampiezza di rete non implica il desktop.

## 3. DHCP, netlink e configurazione di rete

DHCP ottiene indirizzo, maschera, gateway e DNS con scoperta, offerta, richiesta e ACK. Il client conserva il lease e programma rinnovo (T1) e rebinding (T2); i dati vengono applicati a interfaccia e FIB e notificati a userspace. Se il kernel scrive l'indirizzo ma non la rotta o l'ARP, NetworkManager sembra connesso mentre il traffico ignora la configurazione. `NETLINK_ROUTE` gestisce dump (`RTM_GETLINK`, `GETADDR`, `GETROUTE`), ACK/DONE, gruppi e mutazioni di link, indirizzo e rotta usati da `iproute2` e NetworkManager; conserva il `nlmsg_pid` del mittente e tollera padding e allineamento. `NETLINK_GENERIC` copre famiglie generiche; `NETLINK_KOBJECT_UEVENT` notifica cambi con gruppi, unicast/multicast, snapshot al binding, `IFINDEX`, replay dell'inventario (`/dev/char`, `/dev/block`) e `uevent` scrivibile in `sysfs`.

Controllo e dati condividono stato: `ip link/addr`, route e ARP mutano strutture reali. Gli initramfs copiano `resolv.conf`; NetworkManager e systemd configurano da userspace. Ferrite, Rux e Ferrix integrano userland Arch, Ubuntu e Debian; tutti dipendono dal fatto che netlink e `sysfs` riflettano lo stato.

## 4. AF_UNIX, credenziali e sicurezza dei parser

`AF_UNIX` supporta `SOCK_STREAM`, `SOCK_DGRAM` e `SOCK_SEQPACKET`, con nomi nel filesystem o astratti (`@nombre`). I socket di sessione risiedono in `$XDG_RUNTIME_DIR` con permessi `0700`; il kernel applica ownership e umask. `SCM_RIGHTS` trasferisce l'oggetto reale del descrittore, non una copia di flag; `dup` e il passaggio via socket conservano lo stato. `SCM_CREDENTIALS`, `SO_PASSCRED`, `SO_PEERCRED` e `SO_PASSPIDFD` autenticano il mittente in D-Bus, systemd e logind. `sendmsg` di flussi grandi, `shutdown` e `ioctl(SIOCOUTQ)` senza `ENOTTY` completano ciò che usano Wayland, D-Bus, NetworkManager, `dbus-coredump` e i container.

La sicurezza di rete tratta ogni pacchetto come dato non affidabile. I parser validano lunghezze, offset, checksum, opzioni e sovrapposizioni di frammenti, e limitano cicli e allocazioni. Netfilter o eBPF restano fuori da un ambito minimo senza una politica che li giustifichi: ampliano la superficie e richiedono test. TLS e GPG appartengono a userspace; il kernel fornisce socket, tempo, `getrandom` e filesystem. Spostare la pila in userspace scambia quel rischio con IPC e permessi di servizio.

## 5. Modelli di driver ed esempi confrontati

Il supporto hardware separa scoperta (UEFI/ACPI, PCIe ECAM, virtio), risorse (BAR, Memory Space, Bus Master, IRQ/MSI/MSI-X, DMA), modello di dispositivo (probe, `sysfs`/`uevent`, devtmpfs, energia) e driver.

| Modello | Meccanismo | Vantaggio | Costo o requisito | Esempi |
|---|---|---|---|---|
| Nel kernel con feature | Driver nel kernel, caricamento opzionale | Prestazioni e accesso diretto | Un guasto influisce sul kernel; politiche conservative | Ferrite, Rux, Linux, BSD |
| Userspace con IOMMU | Handle (`IoMapping`, `Interrupt`, `Vmo`, `Channel`) a un gestore; driver isolato | Isolamento, riavvio, DMA ristretto | IOMMU obbligatoria, ABI dei driver, anelli e ciclo di vita | Ferrix (ring 3), Redox, qunix (pianificato) |
| Moduli con ABI propria | Artefatto firmato, simboli limitati, caricamento controllato | Estendibilità | Versione, firma e scaricamento sicuro | Kavrion KMA; ELF di Zinnia |
| Dispositivo tipizzato | Tipi per bus, classe e attributi | Meno downcast ed errori di classe | Framework maturo | Asterinas (`Driver<B>`) |

Ferrix porta l'isolamento all'estremo: `devmgr` avvia i driver come processi con anelli di descrittori in un VMO e doorbell, non IPC per richiesta; i `Job` permettono di riavviarli. Richiede IOMMU VT-d/SMMUv3 ed è un obiettivo di maturità. Ferrite mantiene i driver nel kernel con blocklist PCI, NVMe in sola lettura per impostazione predefinita fino ad autorizzazione esplicita e verifica della GPT, allowlist amministrativa e spegnimento ordinato in caso di panico. Zinnia usa librerie ELF dall'initrd; documenta il costo di Cargo, target proprio e vtable, motivo del suo ramo C23. Kavrion separa KMA da Linux e non implementa `.ko` né KABI.

## 6. Bus, dispositivi e risorse

| Bus o dispositivo | Funzione e requisiti | Nota di rischio o maturità |
|---|---|---|
| PCIe/ECAM | Enumerazione, BAR, MSI/MSI-X | Validare range e sovrapposizioni |
| virtio | Blocco, rete, GPU 2D, input, console, 9p | Base QEMU; non riproduce hardware fisico |
| NVMe | Code di invio/completamento, blocchi, flush | Scrittura e blocklist prima dell'hardware reale |
| xHCI/HID | USB, tastiera, mouse, HID, archiviazione | Ioctl e descrittori; PS/2 alternativo |
| NIC | virtio-net, e1000e, r8169 | Interruzioni, code e SMP |
| AHCI/SATA | Disco e cablaggio di avvio | Complemento di NVMe |
| ACPI/AML | Tabelle, EC, energia, hotplug, spegnimento | Senza AML non ci sono batteria né spegnimento pulito |
| TPM 2.0 | Misurazione, Secure Boot, segreti | Firmware e chiavi; `swtpm` |
| HDA/audio | ALSA/PipeWire | Fuori dal primo MVP |

I descrittori di NVMe, virtio o HID contengono indici e lunghezze che vanno validati, come ACPI e il firmware. Zinnia integra uACPI ed esegue Weston/X11 su un ThinkPad E14 G7; Ferrix porta disco e rete in ring 3; Nyx affronta GPU Gen9 e Wi-Fi su un portatile reale; la maggior parte si muove in QEMU o su una o due macchine. Il Wi-Fi richiede firmware, 802.11 e mac80211, fuori da un MVP.

## 7. Isolamento DMA, IOMMU e sicurezza hardware

Il modello di minacce include kernel→hardware: senza IOMMU, un dispositivo o driver difettoso può scrivere memoria arbitraria. La IOMMU traduce gli indirizzi dei dispositivi e limita ogni dominio; per BDF ogni dispositivo riceve le pagine DMA di cui ha bisogno e il kernel valida buffer e lunghezze. I descrittori restituiti vengono validati prima di mappare o liberare memoria, e i pin durano fino al completamento del trasferimento. Le politiche di bring-up completano la base: allowlist di registri MMIO (Ferrix), blocklist PCI per non toccare dischi né flash dell'host, blocco di scrittura fino ad autorizzazione esplicita (Ferrite), validazione di ACPI e firmware, firma dei moduli e keyring con revoca. TPM e Secure Boot coprono l'avvio, non il DMA. Ferrix richiede IOMMU per il ring 3; Asterinas tipizza i dispositivi nel kernel; Ferrite applica politiche conservative; qunix pianifica driver Linux in userspace con IOMMU; Redox assume l'IPC del microkernel.

## 8. Test di rete, driver e validazione

L'evidenza si organizza per livelli: test di host per parser, layout e ioctl; guest per syscall e semantica; smoke QEMU/OVMF con TCG e KVM; integrazione con pacchetti, rete e desktop; e stress, caos, fuzzing e verifica formale. Ogni risultato indica profilo, accelerazione, CPU, RAM, timeout e log; un verde senza queste condizioni è privo di valore probatorio. I controlli negativi —rompere il controllo e vedere che il test fallisce— validano la prova.

Ferrite esegue ABI differenziale contro Linux host, nove suite (ABI, audio, rete, ext4/JBD2, USB, CUDA, lockdep SMP, parser, Loom/Kani), `selfhost` e soak; Ferrix richiede evidenza per ogni affermazione e verifica dopo centinaia di interruzioni QEMU; Rux combina LTP (1.139/1.869), 2.706 casi, 164 Kani, 8 Loom, 4 SPIN e Miri notturno; Asterinas usa `ktest` e xfstests; Zinnia valida in QEMU e su portatile fisico. La matrice rappresentativa incrocia TCG/KVM, 1/4/8 CPU, 512 MiB/4 GiB/16 GiB, virtio-blk/NVMe, virtio-input/xHCI, virtio-net/e1000e, debug/release, hash e catture.

## 9. Caso di studio: Kavrion e X

Taglio 2026-12-20. Kavrion è un framekernel Rust con ABI Linux x86_64, senza KABI Linux, nella distribuzione X. In rete, l'inventario comprende loopback, ARP, virtio-net, e1000e e r8169; IPv4, ICMP e frammentazione/riassemblaggio di base; UDP e TCP con ritrasmissione di SYN e dati, RTO/RTT, riassemblaggio fuori ordine, finestra del peer, congestione minima, `TIME_WAIT` e keepalive; socket `AF_INET`, `AF_UNIX` e `AF_NETLINK` con opzioni `SO_*`, timeout, `MSG_PEEK`, `sendmsg/recvmsg` e `sendmmsg`. Il client DHCP copre rinnovo e rebinding; in QEMU user-net usa `10.0.2.15/24`, gateway `10.0.2.2` e DNS `10.0.2.3`, e NetworkManager gestisce `lo` e `eth0`. L'initramfs copia `resolv.conf` nella radice. Nello stato dichiarato di 2026-12 si è verificata l'uscita WAN con `curl` HTTPS in QEMU, `ip a`/`ip route`, HTTP/TCP contro `10.0.2.2`, DHCP e NetworkManager; ICMP `SOCK_DGRAM`/`SOCK_RAW` è stato incorporato dopo il fallimento di `ping`, e conviene verificare il codice per `ping` o `traceroute`.

Netlink implementa dump, ACK/DONE e mutazioni di `NETLINK_ROUTE`, il nucleo di `NETLINK_GENERIC` e `NETLINK_KOBJECT_UEVENT` con snapshot e replay dell'inventario; FIB e ARP riflettono `ip link/addr` e le route. `AF_UNIX` supporta i tre tipi, `SCM_RIGHTS` sul `FdObject` reale, credenziali e socket astratti; è usato in Wayland, D-Bus, systemd, logind, NetworkManager, `dbus-coredump` e container. La rete è protetta con parser limitati e validazione di checksum, opzioni e sovrapposizioni; netfilter/eBPF restano fuori dall'MVP e TLS/GPG rimangono in userspace.

Nell'hardware, PCIe/ECAM ha test di host; virtio copre blocco, rete, GPU 2D, input, console e 9p; ci sono driver/smoke di NVMe, xHCI/HID con USB in evoluzione, AHCI/SATA per l'avvio, Ethernet (virtio-net/e1000e/r8169), ACPI/AML per tabelle, EC, energia e spegnimento, TPM 2.0 su virtio/CRB con `swtpm`, IOMMU/VT-d con domini per BDF in QEMU e base HDA con test di host; il Wi-Fi resta fuori dall'MVP. KMA definisce un `.kmod` ELF64 `ET_REL` con `.kma.meta` e `.kma.signature`, firma Ed25519 di 64 B più `key_id` di 16 B, digest canonico, simboli con versione FNV-1a, dipendenze semver in ordine topologico, refcount e quiescenza; proibisce TLS, array `init`/`fini` e W+X. Lo stato è M0–M3 con test e fixture; rotazione, fuzzing/formalizzazione ed export restano in sospeso.

La matrice registrata include `dhcp-smoke`, `tcp-server-smoke`, `xpm-net-smoke`, `xpm-aur-smoke`, `tls-smoke`, `gpg-smoke`, `nvme`, `xhci`, `e1000e`, `iommu`, `aml`, `tpm`, `secureboot` e `matrix-smoke`, su TCG/KVM, 1/4/8 CPU, 512 MiB/4 GiB/16 GiB di RAM, virtio-blk/NVMe, virtio-input/xHCI, virtio-net/e1000e, virtio-gpu/headless e debug/release, con log seriali, marcatori, hash e catture. Lacune dichiarate: pianificazione RX/TX sotto carico e SMP; isolamento DMA rigoroso e politica di dispositivi non affidabili; hardware fisico NVMe/SATA, xHCI/HID, Ethernet e ACPI/EC/energia; Wi-Fi e Bluetooth fuori dall'MVP; diagnostica (`ethtool` di base, `/proc/net`, `SOCK_DIAG`, opzioni rimanenti); audio/HDA e input reale; caos con perdita, corruzione, disconnessione e sospensione/ripresa.

## 10. Limiti e agenda aperta

Persistono tre lacune. L'hardware fisico è minoritario (Ferrix, Zinnia e Nyx); Wi-Fi, audio, sospensione e USB completo sono di un altro ordine. L'isolamento DMA rigoroso è dichiarato come direzione, raramente con matrice di guasti e dispositivi non affidabili. L'evidenza è di solito uno smoke QEMU; mancano ABI differenziale, fuzzing dei descrittori e caos SMP. I moduli con ABI propria richiedono compatibilità, firma e revoca; caricare `.ko` implicherebbe il KABI. L'agenda include hardware reale circoscritto con blocklist e sola lettura, IOMMU per dispositivo, sospensione e caos, e osservabilità standard.

## Conclusioni

Rete e driver concentrano compatibilità osservabile e sicurezza hardware. TCP completo, DHCP con netlink, `AF_UNIX` con credenziali e descrittori reali e parser limitati sono il minimo per userspace standard. Nei driver, il design oscilla tra kernel con politiche conservative (Ferrite), userspace con IOMMU (Ferrix), tipizzazione (Asterinas) e moduli con ABI propria (Kavrion KMA). Kavrion mostra una pila ampia ed evidenza QEMU, con lacune in hardware fisico, isolamento rigoroso, SMP e caos.

---

*Serie «La frontiera del nucleo»: [indice](../introduccion-y-metodo/) · precedente: [Filesystem e VFS — La frontiera del nucleo — VI](../filesystems-y-vfs/) · successivo: [Grafica e sessione Wayland — La frontiera del nucleo — VIII](../graficos-y-wayland/).*
