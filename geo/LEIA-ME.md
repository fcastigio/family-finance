# Mapas e cidades

Arquivos usados pelo relatório "Gastos no mapa" e pelo campo Cidade. São dados públicos, iguais para todo mundo; nenhum dado da família fica aqui.

- `world.json` e `map/XX.json`: contornos dos países e dos estados (EUA e Brasil), do [Natural Earth](https://www.naturalearthdata.com/) (domínio público), compactados em inteiros (diferenças entre pontos, divididas por `q`).
- `cities/XX.txt`: cidades com mais de 1.000 habitantes por país (`nome|estado|latitude|longitude`, da maior para a menor), do [GeoNames](https://www.geonames.org/) (licença [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), pelo pacote `all-the-cities`. `cities/top.txt` traz as maiores do mundo, para a busca achar a cidade mesmo com outro país escolhido.
