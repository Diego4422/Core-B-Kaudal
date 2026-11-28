import { http } from 'msw/http';
import { endpoint } from '../api/contracts';
import { createDispatcher } from '../api/dispatch';
import type { Repository } from '../api/repository';

export function createHandlers(origin: string, repo: Repository) {
  const url = new URL(endpoint, origin).href;
  const dispatch = createDispatcher(repo);
  return [
    http.get(url, ({ request }) => dispatch(request)),
    http.post(url, ({ request }) => dispatch(request)),
    http.get(`${url}/reset-plan`, ({ request }) => dispatch(request)),
    http.post(`${url}/reset`, ({ request }) => dispatch(request)),
    http.delete(`${url}/:id`, ({ request }) => dispatch(request)),
  ];
}
