---
title: "Réseau, pilotes et matériel — La frontière du noyau — VII"
description: "Analyse de la pile réseau en couches, de TCP, DHCP, netlink, AF_UNIX, des modèles de pilotes, de PCIe, virtio, IOMMU/DMA, des tests et du cas Kavrion."
keywords: ["pile réseau", "TCP/IP", "netlink", "AF_UNIX", "DHCP", "modèles de pilotes", "IOMMU", "DMA", "PCIe", "virtio", "KMA", "Kavrion", "Xscriptor", "Óscar Preciado"]
author: "Xscriptor — Óscar Preciado"
date: "2026-12-21"
part: 7
categories: ["Technologie", "Recherche", "Systèmes d'exploitation", "Réseau et pilotes"]
image: "/images/blog/nucleo-frontera-7.webp"
---

# Réseau, pilotes et matériel — La frontière du noyau — VII

## Résumé

Cette partie passe en revue la pile réseau et le modèle de pilotes comme frontières entre userspace et matériel : couches liaison, réseau, transport, sockets et configuration ; exigences de TCP ; DHCP, netlink, AF_UNIX et validation des parseurs. Elle compare quatre modèles de pilote (noyau, userspace avec IOMMU, modules à ABI propre, périphérique typé), les bus PCIe, virtio, NVMe, xHCI, AHCI, ACPI/AML et TPM 2.0, l'isolation DMA et les tests. La comparaison externe utilise l'instantané du 2026-12-18 ; le cas Kavrion, le relevé du 2026-12-20.

## 1. Pile réseau en couches

La pile sépare les responsabilités afin que chaque couche valide son entrée et offre un contrat stable à la couche supérieure. Chaque interface a `ifindex`, des flags, des files, une MAC et des attributs dans `sysfs` ; la FIB et le cache ARP relient IP aux voisins.

| Couche | Responsabilité | Interface et exemples |
|---|---|---|
| Liaison | Trames, loopback, voisins, NIC | `lo`/`eth0`, ARP, virtio-net, e1000e, r8169 ; `ifindex`, flags, `uevent` |
| Réseau | Adressage, routes, ICMP | IPv4, ICMP, fragmentation/réassemblage, FIB, netlink |
| Transport | Livraison de bout en bout | UDP ; TCP avec états, retransmission et fenêtre |
| Sockets | Contrat avec userspace | `AF_INET`, `AF_UNIX`, `AF_NETLINK` ; `SO_*`, timeouts, `sendmsg`/`recvmsg` |
| Configuration | Adresse, routes et DNS | Client DHCP, NetworkManager, `/etc/resolv.conf` |

NIC virtuelle et physique diffèrent par les interruptions, les files et la mémoire ; loopback conserve la livraison locale. Les monolithiques (Linux, BSD, Ferrite, Rux) intègrent la pile complète ; les micro-noyaux déplacent protocoles ou pilotes vers userspace. DragonOS privilégie netns, `veth`, ponts et `nftables` ; ceux orientés bureau, les sockets et DNS. Ferrite et Ferrix déclarent le réseau avec `curl` HTTPS, `git clone` et `sshd` ; Ferrix ajoute la NIC physique.

## 2. Exigences fonctionnelles de TCP

Le handshake initial et `send` ne constituent pas TCP. Le contrat observable inclut l'établissement (SYN, SYN-ACK, ACK), la fermeture ordonnée (`FIN_WAIT_*`, `CLOSE_WAIT`, `TIME_WAIT`) et RST. La machine à états coordonne séquences, ACK cumulatifs, retransmission par timeout (RTO) avec RTT estimé, fast retransmit, réassemblage hors ordre et tampon de réception. La fenêtre du pair, le `window scaling` et un contrôle de congestion basique limitent le volume en vol ; `SO_SNDBUF`/`SO_RCVBUF` et les timeouts l'exposent. `TCP_NODELAY`, keepalive, `MSG_PEEK` et `shutdown(SHUT_*)` font partie de l'ABI.

Les erreurs aussi : ICMP unreachable répercuté au socket, timeouts, `EADDRINUSE`, `ECONNREFUSED`, `ECONNRESET` et `EPIPE`. Côté serveur, `bind`, `listen` et `accept`/`accept4` exigent un backlog et des adresses corrects. La validation requiert perte, latence et réordonnancement simulés, connexions concurrentes, transferts volumineux avec SHA-256, fermeture brutale et `TIME_WAIT`. Ferrite intègre le réseau à sa suite d'ABI différentielle ; Rux déclare AF_UNIX, netlink, binder et io_uring ; DragonOS couvre netns et nftables, mais l'ampleur réseau n'implique pas le bureau.

## 3. DHCP, netlink et configuration réseau

DHCP obtient adresse, masque, passerelle et DNS via découverte, offre, requête et ACK. Le client conserve le bail et programme le renouvellement (T1) et le rebinding (T2) ; les données sont appliquées à l'interface et à la FIB et notifiées à userspace. Si le noyau écrit l'adresse mais ni la route ni ARP, NetworkManager semble connecté alors que le trafic ignore la configuration. `NETLINK_ROUTE` traite les vidages (`RTM_GETLINK`, `GETADDR`, `GETROUTE`), ACK/DONE, groupes et mutations de lien, d'adresse et de route utilisées par `iproute2` et NetworkManager ; il conserve le `nlmsg_pid` de l'émetteur et tolère padding et alignement. `NETLINK_GENERIC` couvre les familles génériques ; `NETLINK_KOBJECT_UEVENT` notifie les changements avec groupes, unicast/multicast, snapshot à l'attache, `IFINDEX`, répétition d'inventaire (`/dev/char`, `/dev/block`) et `uevent` inscriptible dans `sysfs`.

Contrôle et données partagent l'état : `ip link/addr`, routes et ARP mutent de vraies structures. Les initramfs copient `resolv.conf` ; NetworkManager et systemd configurent depuis userspace. Ferrite, Rux et Ferrix intègrent des userlands Arch, Ubuntu et Debian ; tous dépendent du fait que netlink et `sysfs` reflètent l'état.

## 4. AF_UNIX, identifiants et sécurité des parseurs

`AF_UNIX` prend en charge `SOCK_STREAM`, `SOCK_DGRAM` et `SOCK_SEQPACKET`, avec des noms dans le filesystem ou abstraits (`@nom`). Les sockets de session vivent dans `$XDG_RUNTIME_DIR` avec des permissions `0700` ; le noyau applique l'ownership et l'umask. `SCM_RIGHTS` transfère l'objet réel du descripteur, pas une copie des flags ; `dup` et le passage par socket conservent l'état. `SCM_CREDENTIALS`, `SO_PASSCRED`, `SO_PEERCRED` et `SO_PASSPIDFD` authentifient l'émetteur dans D-Bus, systemd et logind. `sendmsg` de gros flux, `shutdown` et `ioctl(SIOCOUTQ)` sans `ENOTTY` complètent ce qu'utilisent Wayland, D-Bus, NetworkManager, `dbus-coredump` et les conteneurs.

La sécurité réseau traite chaque paquet comme une donnée non fiable. Les parseurs valident longueurs, offsets, checksums, options et chevauchements de fragments, et bornent boucles et allocations. Netfilter ou eBPF restent hors d'un périmètre minimal sans politique qui les justifie : ils élargissent la surface et exigent des tests. TLS et GPG appartiennent à userspace ; le noyau fournit sockets, temps, `getrandom` et filesystem. Déplacer la pile vers userspace échange ce risque contre de l'IPC et des permissions de service.

## 5. Modèles de pilotes et exemples comparés

Le support matériel sépare découverte (UEFI/ACPI, PCIe ECAM, virtio), ressources (BAR, Memory Space, Bus Master, IRQ/MSI/MSI-X, DMA), modèle de périphérique (probe, `sysfs`/`uevent`, devtmpfs, énergie) et pilote.

| Modèle | Mécanisme | Avantage | Coût ou exigence | Exemples |
|---|---|---|---|---|
| Dans le noyau avec features | Pilote dans le noyau, chargement optionnel | Performance et accès direct | Une défaillance affecte le noyau ; politiques conservatrices | Ferrite, Rux, Linux, BSD |
| Userspace avec IOMMU | Handles (`IoMapping`, `Interrupt`, `Vmo`, `Channel`) vers un gestionnaire ; pilote isolé | Isolation, redémarrage, DMA restreint | IOMMU obligatoire, ABI de pilotes, anneaux et cycle de vie | Ferrix (ring 3), Redox, qunix (planifié) |
| Modules à ABI propre | Artefact signé, symboles limités, chargement contrôlé | Extensibilité | Version, signature et déchargement sûr | Kavrion KMA ; ELF de Zinnia |
| Périphérique typé | Types pour bus, classe et attributs | Moins de downcasts et d'erreurs de classe | Cadre mature | Asterinas (`Driver<B>`) |

Ferrix pousse l'isolation à l'extrême : `devmgr` lance les pilotes comme des processus avec des anneaux de descripteurs dans un VMO et une porte de cloche, pas d'IPC par requête ; les `Job` permettent de les redémarrer. Il exige IOMMU VT-d/SMMUv3 et c'est un objectif de maturité. Ferrite maintient les pilotes dans le noyau avec blocklist PCI, NVMe en lecture seule par défaut jusqu'à autorisation explicite et vérification de GPT, allowlist administrative et arrêt ordonné en cas de panique. Zinnia utilise des bibliothèques ELF depuis initrd ; il documente le coût de Cargo, cible propre et vtables, raison de sa branche C23. Kavrion sépare KMA de Linux et n'implémente ni `.ko` ni KABI.

## 6. Bus, périphériques et ressources

| Bus ou périphérique | Fonction et exigences | Note de risque ou de maturité |
|---|---|---|
| PCIe/ECAM | Énumération, BAR, MSI/MSI-X | Valider plages et chevauchements |
| virtio | Bloc, réseau, GPU 2D, input, console, 9p | Base QEMU ; ne reproduit pas le matériel physique |
| NVMe | Files d'envoi/complétion, blocs, flush | Écriture et blocklist avant matériel réel |
| xHCI/HID | USB, clavier, souris, HID, stockage | Ioctls et descripteurs ; PS/2 alternatif |
| NIC | virtio-net, e1000e, r8169 | Interruptions, files et SMP |
| AHCI/SATA | Disque et câblage de démarrage | Complément de NVMe |
| ACPI/AML | Tables, EC, énergie, hotplug, arrêt | Sans AML, pas de batterie ni d'arrêt propre |
| TPM 2.0 | Mesure, Secure Boot, secrets | Firmware et clés ; `swtpm` |
| HDA/audio | ALSA/PipeWire | Hors du premier MVP |

Les descripteurs de NVMe, virtio ou HID contiennent des indices et des longueurs à valider, tout comme ACPI et le firmware. Zinnia intègre uACPI et exécute Weston/X11 sur un ThinkPad E14 G7 ; Ferrix amène disque et réseau en ring 3 ; Nyx affronte GPU Gen9 et Wi-Fi sur un ordinateur portable réel ; la plupart évoluent dans QEMU ou sur une ou deux machines. Wi-Fi exige firmware, 802.11 et mac80211, hors d'un MVP.

## 7. Isolation DMA, IOMMU et sécurité matérielle

Le modèle de menaces inclut noyau→matériel : sans IOMMU, un périphérique ou un pilote défectueux peut écrire une mémoire arbitraire. L'IOMMU traduit les adresses de périphérique et limite chaque domaine ; par BDF, chaque périphérique reçoit les pages DMA dont il a besoin et le noyau valide tampons et longueurs. Les descripteurs retournés sont validés avant de mapper ou libérer de la mémoire, et les pins durent jusqu'à la fin du transfert. Les politiques de bring-up complètent la base : allowlist de registres MMIO (Ferrix), blocklist PCI pour ne pas toucher les disques ni le flash de l'hôte, blocage en écriture jusqu'à autorisation explicite (Ferrite), validation ACPI et firmware, signature de modules et keyring avec révocation. TPM et Secure Boot couvrent le démarrage, pas le DMA. Ferrix exige IOMMU pour ring 3 ; Asterinas type les périphériques dans le noyau ; Ferrite applique des politiques conservatrices ; qunix planifie des pilotes Linux en userspace avec IOMMU ; Redox assume l'IPC de micro-noyau.

## 8. Tests réseau, pilotes et validation

La preuve est organisée par niveaux : tests hôtes pour parseurs, layouts et ioctls ; invité pour appels système et sémantique ; smokes QEMU/OVMF avec TCG et KVM ; intégration avec paquets, réseau et bureau ; et stress, chaos, fuzzing et vérification formelle. Chaque résultat indique profil, accélération, CPU, RAM, timeout et log ; un vert sans ces conditions n'a aucune valeur probante. Les contrôles négatifs — casser la vérification et voir le test échouer — valident le test.

Ferrite exécute une ABI différentielle contre l'hôte Linux, neuf suites (ABI, audio, réseau, ext4/JBD2, USB, CUDA, lockdep SMP, parseurs, Loom/Kani), `selfhost` et soak ; Ferrix exige une preuve par affirmation et une vérification après des centaines de coupures QEMU ; Rux combine LTP (1.139/1.869), 2.706 cas, 164 Kani, 8 Loom, 4 SPIN et Miri nocturne ; Asterinas utilise `ktest` et xfstests ; Zinnia valide dans QEMU et sur ordinateur portable physique. La matrice représentative croise TCG/KVM, 1/4/8 CPU, 512 MiB/4 GiB/16 GiB, virtio-blk/NVMe, virtio-input/xHCI, virtio-net/e1000e, debug/release, hashes et captures.

## 9. Étude de cas : Kavrion et X

Relevé du 2026-12-20. Kavrion est un framekernel Rust à ABI Linux x86_64, sans KABI Linux, dans la distribution X. En réseau, l'inventaire couvre loopback, ARP, virtio-net, e1000e et r8169 ; IPv4, ICMP et fragmentation/réassemblage basique ; UDP et TCP avec retransmission de SYN et de données, RTO/RTT, réassemblage hors ordre, fenêtre du pair, congestion minimale, `TIME_WAIT` et keepalive ; sockets `AF_INET`, `AF_UNIX` et `AF_NETLINK` avec options `SO_*`, timeouts, `MSG_PEEK`, `sendmsg/recvmsg` et `sendmmsg`. Le client DHCP couvre renouvellement et rebinding ; dans QEMU user-net, il utilise `10.0.2.15/24`, passerelle `10.0.2.2` et DNS `10.0.2.3`, et NetworkManager gère `lo` et `eth0`. L'initramfs copie `resolv.conf` à la racine. Dans l'état déclaré de 2026-12, la sortie WAN avec `curl` HTTPS dans QEMU, `ip a`/`ip route`, HTTP/TCP contre `10.0.2.2`, DHCP et NetworkManager ont été vérifiés ; ICMP `SOCK_DGRAM`/`SOCK_RAW` a été ajouté après l'échec de `ping`, et il convient de vérifier le code pour `ping` ou `traceroute`.

Netlink implémente les vidages, ACK/DONE et mutations de `NETLINK_ROUTE`, le cœur de `NETLINK_GENERIC` et `NETLINK_KOBJECT_UEVENT` avec snapshot et replay d'inventaire ; FIB et ARP reflètent `ip link/addr` et les routes. `AF_UNIX` prend en charge les trois types, `SCM_RIGHTS` sur le `FdObject` réel, les identifiants et les sockets abstraits ; il est utilisé dans Wayland, D-Bus, systemd, logind, NetworkManager, `dbus-coredump` et les conteneurs. Le réseau est protégé par des parseurs bornés et la validation des checksums, options et chevauchements ; netfilter/eBPF restent hors du MVP et TLS/GPG restent dans userspace.

Côté matériel, PCIe/ECAM a des tests hôtes ; virtio couvre bloc, réseau, GPU 2D, input, console et 9p ; il y a un pilote/smoke NVMe, xHCI/HID avec USB en évolution, AHCI/SATA pour le démarrage, Ethernet (virtio-net/e1000e/r8169), ACPI/AML pour tables, EC, énergie et arrêt, TPM 2.0 sur virtio/CRB avec `swtpm`, IOMMU/VT-d avec domaines par BDF dans QEMU et une base HDA avec tests hôtes ; Wi-Fi reste hors du MVP. KMA définit un `.kmod` ELF64 `ET_REL` avec `.kma.meta` et `.kma.signature`, signature Ed25519 de 64 B plus `key_id` de 16 B, digest canonique, symboles avec version FNV-1a, dépendances semver en ordre topologique, refcount et quiescence ; il interdit TLS, les tableaux `init`/`fini` et W+X. L'état est M0–M3 avec tests et fixtures ; rotation, fuzzing/formalisation et exports restent en suspens.

La matrice enregistrée inclut `dhcp-smoke`, `tcp-server-smoke`, `xpm-net-smoke`, `xpm-aur-smoke`, `tls-smoke`, `gpg-smoke`, `nvme`, `xhci`, `e1000e`, `iommu`, `aml`, `tpm`, `secureboot` et `matrix-smoke`, sur TCG/KVM, 1/4/8 CPU, 512 MiB/4 GiB/16 GiB de RAM, virtio-blk/NVMe, virtio-input/xHCI, virtio-net/e1000e, virtio-gpu/headless et debug/release, avec logs de série, marqueurs, hashes et captures. Lacunes déclarées : ordonnancement RX/TX sous charge et SMP ; isolation DMA stricte et politique de périphériques non fiables ; matériel physique NVMe/SATA, xHCI/HID, Ethernet et ACPI/EC/énergie ; Wi-Fi et Bluetooth hors du MVP ; diagnostic (`ethtool` basique, `/proc/net`, `SOCK_DIAG`, options restantes) ; audio/HDA et entrée réelle ; chaos avec perte, corruption, déconnexion et suspension/reprise.

## 10. Limites et agenda ouvert

Trois écarts persistent. Le matériel physique est minoritaire (Ferrix, Zinnia et Nyx) ; Wi-Fi, audio, suspension et USB complet relèvent d'un autre ordre. L'isolation DMA stricte est déclarée comme une direction, rarement avec une matrice de défaillances et de périphériques non fiables. La preuve est souvent un smoke QEMU ; manquent l'ABI différentielle, le fuzzing de descripteurs et le chaos SMP. Les modules à ABI propre exigent compatibilité, signature et révocation ; charger des `.ko` impliquerait KABI. L'agenda inclut du matériel réel circonscrit avec blocklist et lecture seule, l'IOMMU par périphérique, la suspension et le chaos, et l'observabilité standard.

## Conclusions

Réseau et pilotes concentrent la compatibilité observable et la sécurité matérielle. TCP complet, DHCP avec netlink, `AF_UNIX` avec identifiants et descripteurs réels et parseurs bornés sont le minimum pour userspace standard. En matière de pilotes, la conception oscille entre noyau avec politiques conservatrices (Ferrite), userspace avec IOMMU (Ferrix), typage (Asterinas) et modules à ABI propre (Kavrion KMA). Kavrion montre une pile ample et des preuves QEMU, avec des lacunes en matériel physique, isolation stricte, SMP et chaos.

---

*Série « La frontière du noyau » : [index](../introduccion-y-metodo/) · précédent : [Systèmes de fichiers et VFS — La frontière du noyau — VI](../filesystems-y-vfs/) · suivant : [Graphismes et session Wayland — La frontière du noyau — VIII](../graficos-y-wayland/).*
