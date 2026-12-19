import { createStore, compose, applyMiddleware } from "redux";
import thunk from "redux-thunk";
import { createLogger } from "redux-logger";
import { composeWithDevTools } from "redux-devtools-extension";
import { persistCombineReducers } from "redux-persist";
import storage from "redux-persist/lib/storage";
import combineReducers from "../reducers";
import C from "../constants";

const middlewares = [];
const config = {
  key: "root",
  storage,
};

const appReducer = persistCombineReducers(config, combineReducers);
const rootReducer = (state, action) => {
  if (action.type === C.LOGOUT) {
    state = undefined;
  }

  return appReducer(state, action);
};

middlewares.push(thunk);
if (process.env.NODE_ENV === "development") {
  middlewares.push(createLogger());
}

/**
 * Builds a store with the application's reducer and middleware. `store` below is the one instance the app uses;
 * tests call this for a fresh store (src/test-utils/renderWithProviders.js).
 */
export function makeStore(preloadedState = {}) {
  return createStore(
    rootReducer,
    preloadedState,
    process.env.NODE_ENV === "development"
      ? composeWithDevTools(applyMiddleware(...middlewares))
      : compose(applyMiddleware(...middlewares))
  );
}

const store = makeStore();

export default store;
