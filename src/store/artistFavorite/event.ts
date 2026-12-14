import Event from '@/event/Event'


class ArtistFavoriteEvent extends Event {
  artist_favorite_changed() {
    this.emit('artist_favorite_changed')
  }
}


type EventMethods = Omit<EventType, keyof Event>


declare class EventType extends ArtistFavoriteEvent {
  on<K extends keyof EventMethods>(event: K, listener: EventMethods[K]): any
  off<K extends keyof EventMethods>(event: K, listener: EventMethods[K]): any
}

type ArtistFavoriteEventTypes = Omit<EventType, keyof Omit<Event, 'on' | 'off'>>


export const event: ArtistFavoriteEventTypes = new ArtistFavoriteEvent()
