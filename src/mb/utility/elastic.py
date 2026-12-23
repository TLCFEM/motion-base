#  Copyright (C) 2022-2026 Theodore Chang
#
#  This program is free software: you can redistribute it and/or modify
#  it under the terms of the GNU General Public License as published by
#  the Free Software Foundation, either version 3 of the License, or
#  (at your option) any later version.
#
#  This program is distributed in the hope that it will be useful,
#  but WITHOUT ANY WARRANTY; without even the implied warranty of
#  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
#  GNU General Public License for more details.
#
#  You should have received a copy of the GNU General Public License
#  along with this program.  If not, see <https://www.gnu.org/licenses/>.

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager

from mb.utility.env import ELASTIC_HOST, SEARCH_ENGINE

if SEARCH_ENGINE == "opensearch":
    from opensearchpy import AsyncOpenSearch as SearchClient
    from opensearchpy import RequestError as BadRequestError
else:
    from elasticsearch import AsyncElasticsearch as SearchClient
    from elasticsearch import BadRequestError

delay: int = 5


async def bulk_operations(client, *, index: str, operations: list, refresh: bool = False):
    if not operations:
        return {"errors": False, "items": []}

    if SEARCH_ENGINE == "opensearch":
        return await client.bulk(index=index, body=operations, refresh=refresh)

    return await client.bulk(index=index, operations=operations, refresh=refresh)


def generate_elastic_mapping() -> dict:
    return {
        "properties": {
            "id": {"type": "text"},
            "file_name": {"type": "text"},
            "file_hash": {"type": "text"},
            "category": {"type": "text"},
            "region": {"type": "text"},
            "uploaded_by": {"type": "text"},
            "magnitude": {"type": "float"},
            "maximum_acceleration": {"type": "float"},
            "event_time": {"type": "date"},
            "event_location": {"type": "geo_point"},
            "depth": {"type": "float"},
            "station_code": {"type": "text"},
            "station_location": {"type": "geo_point"},
            "station_elevation": {"type": "float"},
            "station_elevation_unit": {"type": "text"},
            "record_time": {"type": "date"},
            "last_update_time": {"type": "date"},
            "sampling_frequency": {"type": "float"},
            "sampling_frequency_unit": {"type": "text"},
            "duration": {"type": "float"},
            "direction": {"type": "text"},
        }
    }


@asynccontextmanager
async def async_elastic():
    async with SearchClient(f"{ELASTIC_HOST}:9200") as client:
        counter: int = 0
        while not await client.ping():
            counter += delay
            if counter > 600:
                raise ConnectionError(f"{SEARCH_ENGINE} is not available.")
            await asyncio.sleep(delay)

        if not await client.indices.exists(index="record"):
            try:
                await client.indices.create(
                    index="record", body={"mappings": generate_elastic_mapping()}
                )
            except BadRequestError as e:
                if not await client.indices.exists(index="record"):
                    raise e

        yield client
