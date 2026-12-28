# Sources and credits

## Bundled material

- [imaflower/plantvillage-mobilenetv3](https://huggingface.co/imaflower/plantvillage-mobilenetv3/tree/d76fe187be1c4c3a5474f835a7a70cd08c7ab085) supplies the ONNX weights, external tensor file, class names and training configuration. The publisher tags the repository MIT. See [model license](backend/model/LICENSE.txt). The app's preprocessing, quality screens and uncertainty rule are local implementation choices. No diagnostic accuracy on Indian farms has been established.
- [PlantVillage test photograph](https://github.com/spMohanty/PlantVillage-Dataset/blob/master/raw/color/Tomato___healthy/000146ff-92a4-4db6-90ad-8fce2ae4fddd___GH_HL%20Leaf%20259.1.JPG) was used to check the data path, with a thumbnail visible in the test evidence. A known example from the model's dataset is not independent validation.
- [Rice paddies and palm trees](https://unsplash.com/photos/green-rice-paddies-with-palm-trees-8sIn5h_z0qw) by @velvetmotionn on Unsplash, converted to WebP. [Unsplash License](https://unsplash.com/license).
- [Front-end dependency notices](docs/CLIENT-LICENSES.txt) include Manrope, Lucide, Leaflet, Leaflet-Geoman, Turf, React, Next and the other direct dependencies. Version details are in the lockfile. Python packages are installed locally with their own licenses.

## Online data

- [OpenStreetMap copyright](https://www.openstreetmap.org/copyright), [Nominatim policy](https://operations.osmfoundation.org/policies/nominatim/) and [tile policy](https://operations.osmfoundation.org/policies/tiles/). The app searches on explicit submit, scopes queries to India, caches results and spaces upstream requests in its single-server demo process. For multi-worker use select a suitable service with coordinated rate limits and caching.
- [Sentinel-2 cloudless 2024](https://s2maps.eu/) by [EOX](https://maps.eox.at/), modified Copernicus Sentinel data 2024. The demo uses the noncommercial mosaic. Where included in screenshot evidence, the imagery and its overlay are provided under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). The polygon is an example drawn by the browser test. No tile collection ships in the archive.
- [Open-Meteo forecast](https://open-meteo.com/en/docs) and [usage terms](https://open-meteo.com/en/terms). The built-in endpoints target personal demonstration. Verify licensing before any commercial rollout.
- Optional [Copernicus Data Space processing API](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Process.html) and [AGMARKNET data resource](https://data.gov.in/apis/9ef84268-d588-465a-a308-a864a43d0070).
- General nonchemical guidance in Crop Doctor references University of Minnesota Extension on [early blight](https://extension.umn.edu/agriculture/specialty-crops/vegetable-farming/disease-management/early-blight-in-tomato-and-potato) and [bacterial spot](https://extension.umn.edu/agriculture/specialty-crops/vegetable-farming/disease-and-insect-management/bacterial-spot-of-tomato-and-pepper). These references do not establish a pesticide registration in India.
- Public resources link to [PM-KISAN](https://pmkisan.gov.in/), [official scheme FAQ](https://www.pmkisan.gov.in/Documents/RevisedFAQ.pdf), [PMFBY](https://pmfby.gov.in/) and [ICAR Krishi Vigyan Kendras](https://kvk.icar.gov.in/).
