#!/usr/bin/env python3
import json
from parse_pdf import parse_pdf

ANSWERS = {
    1: (["d"], "Podstawy sieci", "Sieć odporna na awarie (fault tolerant) wykorzystuje nadmiarowe (redundantne) ścieżki i szybko odzyskuje sprawność po awarii."),
    2: (["b"], "Podstawy sieci", "QoS nadaje najwyższy priorytet ruchowi czasu rzeczywistego (audio/wideo), następnie krytycznym transakcjom finansowym, a najniższy zwykłemu przeglądaniu WWW."),
    3: (["b"], "Podstawy sieci", "Chmura obliczeniowa pozwala skalować zasoby i usługi bez inwestycji w własny sprzęt, infrastrukturę czy personel."),
    4: (["b"], "Cisco IOS i konfiguracja", "Powłoka (shell) to interfejs (CLI/GUI), poprzez który użytkownik komunikuje się z jądrem systemu operacyjnego."),
    5: (["d"], "Cisco IOS i konfiguracja", "SSH szyfruje połączenie zdalne CLI (w przeciwieństwie do Telnetu, który przesyła dane otwartym tekstem)."),
    6: (["a"], "Cisco IOS i konfiguracja", "Adres IP konfiguruje się w trybie konfiguracji interfejsu (config-if)#, a nie w trybie konfiguracji globalnej (config)#."),
    7: (["b"], "Cisco IOS i konfiguracja", "Kombinacja Ctrl-Shift-6 w Cisco IOS przerywa bieżące procesy takie jak ping, traceroute czy wyszukiwanie DNS."),
    8: (["a", "b"], "Usługi sieciowe", "Zarówno nslookup, jak i ping z nazwą domenową wymuszają zapytanie DNS i pozwalają sprawdzić rozwiązywanie nazw."),
    9: (["b"], "Cisco IOS i konfiguracja", "Zdalne zarządzanie przełącznikiem warstwy 2 konfiguruje się na wirtualnym interfejsie SVI, domyślnie VLAN 1."),
    10: (["a"], "Model OSI i TCP/IP", "TCP (warstwa transportowa) odpowiada za segmentację, kontrolę przepływu (rozmiar okna) i niezawodne dostarczanie segmentów."),
    11: (["d"], "Model OSI i TCP/IP", "Otwarte standardy zapobiegają monopolowi jednego producenta, zachęcają do konkurencji i zapewniają interoperacyjność."),
    12: (["a", "d"], "Model OSI i TCP/IP", "Model warstwowy ułatwia projektowanie protokołów i izoluje warstwy, dzięki czemu zmiany w jednej nie wpływają na pozostałe."),
    13: (["b", "e"], "Model OSI i TCP/IP", "Warstwy Sieci (Network) i Transportu (Transport) w modelu OSI odpowiadają bezpośrednio warstwom Internet i Transport w modelu TCP/IP."),
    14: (["e"], "Model OSI i TCP/IP", "Jednostką danych (PDU) warstwy transportowej jest segment (dla TCP; datagram dla UDP)."),
    15: (["a", "c", "d"], "Warstwa fizyczna i media", "Rzeczywista przepustowość (throughput) zależy od ilości ruchu, jego typu oraz opóźnień wnoszonych przez urządzenia pośredniczące."),
    16: (["c"], "Warstwa fizyczna i media", "Zniekształcenia sygnałów elektrycznych/optycznych należą do warstwy fizycznej (Warstwa 1 modelu OSI)."),
    17: (["a"], "Warstwa fizyczna i media", "UTP (Unshielded Twisted Pair) to skrętka nieekranowana — nie posiada metalowego ekranu ani oplotu."),
    18: (["a", "e"], "Warstwa fizyczna i media", "Światłowód przesyła światło, więc jest całkowicie odporny na zakłócenia EMI/RFI, ale jest droższy od kabla UTP."),
    19: (["c"], "Przełączanie i Ethernet", "Podwarstwa LLC umieszcza w ramce informacje pozwalające wielu protokołom warstwy 3 (np. IPv4 i IPv6) korzystać z tego samego medium."),
    20: (["b"], "Podstawy sieci", "Topologia siatki częściowej (partial mesh) łączy wybrane (nie wszystkie) lokalizacje, dając kompromis między redundancją a kosztem."),
    21: (["c"], "Warstwa fizyczna i media", "Sieci bezprzewodowe Wi-Fi (802.11) używają mechanizmu CSMA/CA (unikanie kolizji)."),
    22: (["b", "d"], "Przełączanie i Ethernet", "Przełączanie cut-through ma dwa warianty: Fast-forward (przewijanie do przodu) oraz Fragment-free (bez fragmentów)."),
    23: (["b", "d"], "Przełączanie i Ethernet", "Przełącznik uczy się adresów z źródłowego MAC ramki, a następnie przekazuje ramkę na podstawie docelowego adresu MAC."),
    24: (["b"], "Przełączanie i Ethernet", "Store-and-forward buforuje całą ramkę i weryfikuje sumę kontrolną FCS/CRC przed jej wysłaniem."),
    25: (["e"], "Routing i ARP", "Host B jest w innej podsieci (/26), więc ramka L2 opuszczająca Host A jest adresowana do bramy domyślnej R2 (MAC: BB:BB:BB:BB:BB:BB)."),
    26: (["b"], "IPv6", "Zera wiodące usuwa się w każdym hekstecie, a najdłuższy ciąg samych zer zastępuje się pojedynczym :: — daje to 2001:0:0:abcd::1."),
    27: (["c"], "IPv6", "Adresy link-local w IPv6 zawsze należą do puli FE80::/10."),
    28: (["a", "d", "f"], "Adresacja IPv4 i podsieci", "192.168.1.245 i 10.15.250.5 to adresy prywatne, a 192.15.301.240 jest niepoprawny (oktet > 255). Pozostałe trzy są publiczne."),
    29: (["a", "c"], "Routing i ARP", "Wynik 'Trace complete' potwierdza łączność z 192.168.100.1, a przed celem (skok 5) znajdują się 4 urządzenia pośrednie (skoki 1–4)."),
    30: (["a"], "Cisco IOS i konfiguracja", "SVI to wirtualny interfejs tworzony programowo (np. interface vlan 1), któremu przypisuje się IP i maskę do zdalnego zarządzania."),
    31: (["d"], "Cisco IOS i konfiguracja", "Klawisz Tab w Cisco IOS automatycznie uzupełnia częściowo wpisane polecenie lub słowo kluczowe."),
    32: (["a"], "Model OSI i TCP/IP", "W modelu TCP/IP za routing i przesyłanie pakietów między sieciami odpowiada warstwa Internet."),
    33: (["c"], "Model OSI i TCP/IP", "Podczas enkapsulacji dane idą w dół stosu: warstwa transportowa tworzy segmenty i przekazuje je do warstwy internetowej (gdzie powstają pakiety)."),
    34: (["c"], "Przełączanie i Ethernet", "Adres MAC (fizyczny) jest na stałe zapisany w karcie sieciowej Ethernet (NIC) i służy do komunikacji w sieci LAN."),
    35: (["b"], "Warstwa fizyczna i media", "Skręcanie par przewodów w kablu miedzianym redukuje przesłuch (crosstalk) dzięki znoszeniu się pól magnetycznych."),
    36: (["c"], "Przełączanie i Ethernet", "Warstwa łącza danych dodaje nagłówek ramki z fizycznymi adresami MAC (źródłowym i docelowym)."),
    37: (["d"], "Przełączanie i Ethernet", "Fast-forward (wariant cut-through) daje najniższe opóźnienia, bo zaczyna przesyłać ramkę natychmiast po odczytaniu docelowego MAC."),
    38: (["b", "d"], "Routing i ARP", "W systemie Windows tablicę routingu wyświetlają polecenia 'route print' oraz 'netstat -r'."),
    39: (["a", "d"], "Routing i ARP", "Dwie podstawowe funkcje routera to wybór najlepszej ścieżki (path selection) oraz przekazywanie pakietów (packet forwarding)."),
    40: (["c"], "Adresacja IPv4 i podsieci", "0xC = 12 = 1100, 0xA = 10 = 1010, więc 0xCA = 11001010."),
    41: (["a"], "IPv6", "Każdy interfejs z włączonym IPv6 musi posiadać co najmniej jeden adres link-local (FE80::/10)."),
    42: (["a"], "Usługi sieciowe", "Żądanie HTTP GET służy do pobierania zasobów (np. stron HTML) z serwera WWW."),
    43: (["c"], "Podstawy sieci", "Przesyłanie pliku na dedykowany serwer plików to klasyczny model klient/serwer."),
    44: (["a"], "Usługi sieciowe", "DNS (Domain Name System) tłumaczy nazwy domenowe / URL na adresy IP."),
    45: (["c"], "Usługi sieciowe", "Zwiększony czas odpowiedzi polecenia ping (RTT) bezpośrednio wskazuje na wzrost opóźnień (latency) w sieci."),
    46: (["a"], "Bezpieczeństwo", "Zapora stanowa (SPI — Stateful Packet Inspection) śledzi aktywne sesje i przepuszcza tylko ruch będący odpowiedzią na żądania wewnętrzne."),
    47: (["c"], "Usługi sieciowe", "Gdy host Windows nie otrzyma adresu od DHCP, automatycznie przypisuje sobie adres APIPA z zakresu 169.254.0.0/16."),
    48: (["a"], "Cisco IOS i konfiguracja", "Polecenie 'terminal monitor' włącza wyświetlanie komunikatów logów i debugowania w zdalnej sesji vty (SSH/Telnet)."),
    49: (["b", "e", "f"], "Cisco IOS i konfiguracja", "SVI nie jest powiązany z fizycznym portem, domyślnie istnieje dla VLAN 1 i umożliwia zdalne zarządzanie przełącznikiem."),
    50: (["b"], "Cisco IOS i konfiguracja", "Konfiguracja adresu IP i włączenie 'interface vlan 1' tworzy/aktywuje wirtualny interfejs przełącznika (SVI)."),
    51: (["a"], "Model OSI i TCP/IP", "Kodowanie (encoding) przekształca bity w sygnały odpowiednie dla medium transmisyjnego (elektryczne, świetlne, radiowe)."),
    52: (["a"], "Adresacja IPv4 i podsieci", "Multicast (grupowy) wysyła jedną wiadomość do wybranej grupy zainteresowanych hostów."),
    53: (["a"], "Podstawy sieci", "BYOD (Bring Your Own Device — przynieś własne urządzenie) to trend polegający na korzystaniu z prywatnych urządzeń w sieci firmowej."),
    54: (["a"], "Podstawy sieci", "Prawda — w sieci peer-to-peer (P2P) każdy host może pełnić rolę zarówno klienta, jak i serwera, bez dedykowanego serwera."),
    55: (["b"], "Model OSI i TCP/IP", "Warstwa łącza danych (L2) odpowiada za wymianę ramek między węzłami we wspólnym lokalnym medium."),
    56: (["a"], "Cisco IOS i konfiguracja", "W wyniku 'show version' widnieje: System image file is \"flash:c1841-advipservicesk9-mz.124-15.T1.bin\" — obraz załadowano z pamięci flash."),
    57: (["c"], "Routing i ARP", "PC2 (192.168.1.2/24) i interfejs VLAN1 przełącznika (192.168.1.1/24) są w tej samej podsieci, więc ping zakończy się sukcesem. PC1 jest w innej podsieci bez routera."),
    58: (["c"], "Adresacja IPv4 i podsieci", "127.0.0.1 to adres pętli zwrotnej (loopback) służący do testowania lokalnego stosu TCP/IP."),
    59: (["b", "c", "d"], "Model OSI i TCP/IP", "DHCP, DNS i FTP działają w warstwie aplikacji. ARP i PPP to warstwa dostępu/łącza, a NAT działa na warstwie sieciowej/transportowej."),
    60: (["c", "d"], "Model OSI i TCP/IP", "IP oraz ICMP to protokoły warstwy internetowej (warstwy 3)."),
    61: (["c"], "Przełączanie i Ethernet", "Adres MAC jest przypisany sprzętowo do karty sieciowej i nie zmienia się przy zmianie sieci (w przeciwieństwie do IP i bramy)."),
    62: (["d"], "Routing i ARP", "Protokół ARP tłumaczy znany adres IP (logiczny) na MAC (fizyczny), wysyłając żądanie rozgłoszeniowe (broadcast / emisja)."),
    63: (["d"], "Routing i ARP", "Błędna brama domyślna uniemożliwia komunikację z hostami w innych sieciach, ale komunikacja w lokalnej sieci LAN nadal działa."),
    64: (["d"], "Warstwa fizyczna i media", "Warstwa fizyczna koduje bity ramki na sygnały elektryczne, optyczne lub fale radiowe przesyłane przez medium."),
    65: (["a", "c"], "Warstwa fizyczna i media", "Światłowód nie przewodzi prądu (włókno szklane/plastikowe) i ze względu na duże zasięgi oraz pasmo służy głównie jako okablowanie szkieletowe."),
    66: (["b"], "Przełączanie i Ethernet", "Przełącznik warstwy 3 potrafi działać jak router — jego fizycznym portom (routed ports) można przypisywać adresy IP."),
    67: (["c"], "Adresacja IPv4 i podsieci", "NAT (a w szczególności PAT/overload) pozwala wielu hostom z prywatnymi IP współdzielić jeden publiczny adres IPv4."),
    68: (["b"], "Routing i ARP", "Domyślna brama PC1 (192.168.1.254) to adres IP interfejsu Router1 podłączonego do tej samej sieci LAN co PC1."),
    69: (["a"], "Usługi sieciowe", "Porty z zakresu 0–1023 to porty dobrze znane (well-known ports)."),
    70: (["a", "d"], "Cisco IOS i konfiguracja", "ROM jest nieulotny i zawiera kod POST/bootstrap; RAM jest ulotny i przechowuje m.in. działającą konfigurację oraz tablicę routingu."),
    71: (["b"], "Cisco IOS i konfiguracja", "Router domyślnie szuka pliku startup-config w NVRAM, następnie na serwerze TFTP, a przy ich braku uruchamia tryb konfiguracji (setup mode)."),
    72: (["a", "d", "e"], "Adresacja IPv4 i podsieci", "Zakresy prywatne RFC 1918 to 10.0.0.0/8, 172.16.0.0/12 (172.16–172.31) oraz 192.168.0.0/16. 172.32.x.x i 192.167.x.x są publiczne, a 224.x.x.x to multicast."),
    73: (["c"], "IPv6", "Każdy hekstet IPv6 składa się z 4 cyfr szesnastkowych (4 × 4 bity = 16 bitów)."),
    74: (["b"], "IPv6", "Polecenie 'ipv6 unicast-routing' globalnie włącza routing IPv6 na routerze Cisco."),
    75: (["d"], "IPv6", "FF00::/8 to adresy multicastowe — mogą być wyłącznie adresem docelowym, nigdy źródłowym."),
    76: (["c"], "Routing i ARP", "ICMP służy do raportowania błędów i dostarczania informacji zwrotnych o problemach z dostarczaniem pakietów IP."),
    77: (["d"], "Podstawy sieci", "Łącze dial-up (wdzwaniane) wykorzystuje modem i standardową analogową linię telefoniczną."),
    78: (["a"], "Adresacja IPv4 i podsieci", "Pingowanie adresu pętli zwrotnej 127.0.0.1 weryfikuje poprawne działanie lokalnego stosu TCP/IP."),
    79: (["b", "d"], "Adresacja IPv4 i podsieci", "Z bloku 192.168.1.64/26 (.64–.127): 18 hostów wymaga /27 (192.168.1.64/27 -> .64–.95, 30 hostów), a 10 hostów wymaga /28 (192.168.1.96/28 -> .96–.111, 14 hostów)."),
    80: (["c"], "Adresacja IPv4 i podsieci", "Dla 100 hostów potrzeba 7 bitów hosta (2^7 - 2 = 126 hostów), czyli 32 - 7 = /25."),
    81: (["c"], "Routing i ARP", "Narzędzie tracert wyświetla kolejne przeskoki (routery) na trasie i wskazuje miejsce utraty lub dużego opóźnienia pakietów."),
    82: (["c"], "Routing i ARP", "Żądanie ARP jest ramką rozgłoszeniową warstwy 2 wysyłaną na docelowy adres MAC FF:FF:FF:FF:FF:FF (FFFF.FFFF.FFFF)."),
    83: (["b"], "Warstwa fizyczna i media", "Auto-MDIX automatycznie wykrywa typ podłączonego kabla (prosty lub krosowany) i odpowiednio dostosowuje linie Tx/Rx."),
    84: (["a", "e"], "Routing i ARP", "Dwa główne komponenty CEF to FIB (Forwarding Information Base) oraz tabela sąsiedztwa (Adjacency Table)."),
    85: (["b"], "IPv6", "Przy prefiksie /64 adres sieci tworzą pierwsze 4 hekstety (64 bity), a reszta jest wyzerowana: 2001:DB8:BC15:A::0."),
    86: (["a"], "Bezpieczeństwo", "Uwierzytelnianie (Authentication w AAA) weryfikuje tożsamość użytkownika — wymaga udowodnienia, kim jest."),
    87: (["d"], "Bezpieczeństwo", "WPA (Wi-Fi Protected Access) dynamicznie generuje nowe klucze szyfrowania przy każdej sesji połączenia klienta."),
    88: (["b"], "Routing i ARP", "Adres docelowy IPv4 pozostaje niezmienny podczas całej drogi (bez NAT), natomiast TTL maleje o 1 na każdym routerze."),
    89: (["c"], "Routing i ARP", "Tracert zwiększa TTL o 1 przy każdym kolejnym skoku. Cel osiągnięto w 13. skoku, więc maksymalne użyte TTL wyniosło 13."),
    90: (["a"], "Usługi sieciowe", "Proces DORA zaczyna się od rozgłoszenia DHCPDISCOVER przez klienta w celu znalezienia serwerów DHCP."),
    91: (["c"], "Bezpieczeństwo", "WEP jest przestarzałym standardem ze słabym, statycznym kluczem i można go bardzo łatwo złamać."),
    92: (["c"], "Cisco IOS i konfiguracja", "Jeśli router załaduje IOS, ale nie znajdzie pliku startup-config w NVRAM, uruchamia kreator trybu konfiguracji (setup mode)."),
    93: (["d"], "Usługi sieciowe", "DHCPACK (Acknowledge) to finalne potwierdzenie od serwera, po którym klient może zacząć używać przydzielonego adresu IP."),
    94: (["c"], "Adresacja IPv4 i podsieci", "Największa podsieć na diagramie wymaga 100 hostów -> potrzeba 7 bitów hosta (2^7 - 2 = 126), czyli maski /25 = 255.255.255.128."),
    95: (["c"], "Warstwa fizyczna i media", "Maksymalną przepustowość ścieżki wyznacza najwolniejsze łącze po drodze (wąskie gardło) — na diagramie jest to łącze szeregowe 128 kb/s."),
    96: (["b"], "Routing i ARP", "PC3 leży w innej sieci, więc PC1 wysyła żądanie ARP o swoją bramę domyślną — router RT1 odpowiada adresem MAC swojego interfejsu Fa0/0."),
    97: (["e"], "Przełączanie i Ethernet", "Docelowego adresu MAC PC3 (12-34-56-78-9A-BE) nie ma w tabeli MAC, więc przełącznik zalewa (floods) ramką wszystkie porty oprócz portu 4, z którego przyszła."),
    98: (["c"], "Adresacja IPv4 i podsieci", "6 bitów hosta oznacza 32 - 6 = 26 bitów sieci (/26), czyli maskę 255.255.255.192."),
    99: (["a"], "Usługi sieciowe", "POP3 (Post Office Protocol v3) służy do pobierania wiadomości e-mail z serwera pocztowego do lokalnego klienta."),
    100: (["a"], "Cisco IOS i konfiguracja", "Interfejs gi0/1 ma opis 'Connects to the Registrar LAN' i adres IP 192.168.235.234 — to jest domyślna brama dla hostów w tej sieci LAN.")
}

def main():
    qs = parse_pdf()
    assert len(qs) == 100, f"Expected 100 questions, got {len(qs)}"

    for q in qs:
        qid = q['id']
        # Cleanly extract CLI block from Q50
        if qid == 50:
            q['text'] = "Technik konfiguruje przełącznik za pomocą następujących poleceń. Co konfiguruje technik?"
            q['code'] = [
                "SwitchA(config)# interface vlan 1",
                "SwitchA(config-if)# ip address 192.168.1.1 255.255.255.0",
                "SwitchA(config-if)# no shutdown"
            ]
        correct, topic, explanation = ANSWERS[qid]
        assert len(correct) == q['selectCount'], f"Q{qid}: selectCount={q['selectCount']} != len(correct)={len(correct)}"
        valid_keys = {o['key'] for o in q['options']}
        for k in correct:
            assert k in valid_keys, f"Q{qid}: answer {k} not in {valid_keys}"
        q['correct'] = correct
        q['topic'] = topic
        q['explanation'] = explanation

    with open('data/questions.json', 'w', encoding='utf-8') as f:
        json.dump(qs, f, ensure_ascii=False, indent=2)

    print(f"Successfully wrote data/questions.json with {len(qs)} verified questions!")
    topics = {}
    for q in qs:
        topics[q['topic']] = topics.get(q['topic'], 0) + 1
    for t, c in sorted(topics.items(), key=lambda x: -x[1]):
        print(f"  - {t}: {c}")

if __name__ == '__main__':
    main()
