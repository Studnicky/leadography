export type ValidationErrorInterface = {
  'message': string;
  'path':    string;
};

export type ValidationResultInterface = {
  'errors': ValidationErrorInterface[];
  'valid':  boolean;
};
